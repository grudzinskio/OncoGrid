import math
import logging

import pandas as pd
from fastapi import APIRouter, HTTPException

from app.backend.models.schemas import (
    AllocationRequest,
    AllocationResponse,
    AllocatedSite,
    FacilityLocation,
)
from app.backend.services.clients.databricks_client import databricks_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/simulations", tags=["simulations"])

_ALLOCATION_SQL = """
SELECT
    state,
    longitude,
    latitude,
    h3_index,
    nearest_facility_dist_km,
    z_vol_raw,
    z_disp_raw,
    n_cohorts
FROM defibrillating_databricks.cancer_data.oncogrid_allocation_view
"""

_FACILITIES_SQL = """
SELECT facility_name, state, longitude, latitude
FROM defibrillating_databricks.cancer_data.screening_facilities
ORDER BY state, facility_name
"""

# ---------------------------------------------------------------------------
# Real US city candidates — (city_name, latitude, longitude)
# ~10-15 cities per state, covering major metros and underserved rural areas.
# Ordered roughly by population but algorithm re-ranks by composite score.
# Source: US Census Bureau / USGS Geographic Names (coordinates ± ~1 km).
# ---------------------------------------------------------------------------
_CITY_CANDIDATES: dict[str, list[tuple[str, float, float]]] = {
    "Alabama": [
        ("Birmingham",   33.5186, -86.8104),
        ("Montgomery",   32.3617, -86.2792),
        ("Huntsville",   34.7304, -86.5861),
        ("Mobile",       30.6954, -88.0399),
        ("Tuscaloosa",   33.2098, -87.5692),
        ("Dothan",       31.2232, -85.3905),
        ("Auburn",       32.6099, -85.4808),
        ("Decatur",      34.6059, -86.9833),
        ("Gadsden",      34.0143, -86.0066),
        ("Florence",     34.7998, -87.6773),
        ("Anniston",     33.6598, -85.8316),
        ("Selma",        32.4074, -87.0211),
        ("Phenix City",  32.4710, -85.0008),
    ],
    "Alaska": [
        ("Anchorage",    61.2181, -149.9003),
        ("Fairbanks",    64.8378, -147.7164),
        ("Juneau",       58.3005, -134.4197),
        ("Sitka",        57.0531, -135.3300),
        ("Ketchikan",    55.3422, -131.6461),
        ("Wasilla",      61.5814, -149.4394),
        ("Kenai",        60.5544, -151.2583),
        ("Kodiak",       57.7900, -152.4072),
        ("Bethel",       60.7922, -161.7558),
        ("Nome",         64.5011, -165.4064),
    ],
    "Arizona": [
        ("Phoenix",      33.4484, -112.0740),
        ("Tucson",       32.2226, -110.9747),
        ("Mesa",         33.4152, -111.8315),
        ("Chandler",     33.3062, -111.8413),
        ("Scottsdale",   33.4942, -111.9261),
        ("Glendale",     33.5387, -112.1860),
        ("Gilbert",      33.3528, -111.7890),
        ("Tempe",        33.4255, -111.9400),
        ("Peoria",       33.5806, -112.2374),
        ("Flagstaff",    35.1983, -111.6513),
        ("Yuma",         32.6927, -114.6277),
        ("Surprise",     33.6292, -112.3679),
        ("Casa Grande",  32.8795, -111.7574),
        ("Sierra Vista", 31.5455, -110.3032),
    ],
    "Arkansas": [
        ("Little Rock",     34.7465, -92.2896),
        ("Fort Smith",      35.3859, -94.3985),
        ("Fayetteville",    36.0626, -94.1574),
        ("Springdale",      36.1867, -94.1288),
        ("Jonesboro",       35.8423, -90.7043),
        ("North Little Rock", 34.7695, -92.2674),
        ("Conway",          35.0887, -92.4421),
        ("Rogers",          36.3320, -94.1185),
        ("Pine Bluff",      34.2284, -92.0032),
        ("Bentonville",     36.3728, -94.2088),
        ("Hot Springs",     34.5037, -93.0552),
        ("Texarkana",       33.4418, -94.0377),
    ],
    "California": [
        ("Los Angeles",     34.0522, -118.2437),
        ("San Diego",       32.7157, -117.1611),
        ("San Jose",        37.3382, -121.8863),
        ("San Francisco",   37.7749, -122.4194),
        ("Fresno",          36.7378, -119.7871),
        ("Sacramento",      38.5816, -121.4944),
        ("Long Beach",      33.7701, -118.1937),
        ("Oakland",         37.8044, -122.2712),
        ("Bakersfield",     35.3733, -119.0187),
        ("Anaheim",         33.8366, -117.9143),
        ("Riverside",       33.9806, -117.3755),
        ("Stockton",        37.9577, -121.2908),
        ("Modesto",         37.6391, -120.9969),
        ("Visalia",         36.3302, -119.2921),
        ("Redding",         40.5865, -122.3917),
        ("Salinas",         36.6777, -121.6555),
        ("Merced",          37.3022, -120.4830),
        ("El Centro",       32.7920, -115.5631),
    ],
    "Colorado": [
        ("Denver",          39.7392, -104.9903),
        ("Colorado Springs", 38.8339, -104.8214),
        ("Aurora",          39.7294, -104.8319),
        ("Fort Collins",    40.5853, -105.0844),
        ("Lakewood",        39.7047, -105.0814),
        ("Thornton",        39.8681, -104.9719),
        ("Pueblo",          38.2544, -104.6091),
        ("Boulder",         40.0150, -105.2705),
        ("Greeley",         40.4233, -104.7091),
        ("Grand Junction",  39.0639, -108.5506),
        ("Longmont",        40.1672, -105.1019),
        ("Loveland",        40.3978, -105.0750),
    ],
    "Connecticut": [
        ("Bridgeport",      41.1865, -73.1952),
        ("New Haven",       41.3083, -72.9279),
        ("Hartford",        41.7658, -72.6851),
        ("Stamford",        41.0534, -73.5387),
        ("Waterbury",       41.5582, -73.0515),
        ("Norwalk",         41.1177, -73.4082),
        ("Danbury",         41.3948, -73.4540),
        ("New Britain",     41.6612, -72.7795),
        ("Meriden",         41.5382, -72.8073),
        ("Bristol",         41.6718, -72.9493),
    ],
    "Delaware": [
        ("Wilmington",      39.7447, -75.5484),
        ("Dover",           39.1582, -75.5244),
        ("Newark",          39.6837, -75.7497),
        ("Middletown",      39.4496, -75.7163),
        ("Smyrna",          39.2993, -75.6052),
        ("Georgetown",      38.6901, -75.3860),
    ],
    "Florida": [
        ("Jacksonville",    30.3322, -81.6557),
        ("Miami",           25.7617, -80.1918),
        ("Tampa",           27.9506, -82.4572),
        ("Orlando",         28.5383, -81.3792),
        ("St. Petersburg",  27.7731, -82.6400),
        ("Hialeah",         25.8576, -80.2781),
        ("Tallahassee",     30.4518, -84.2807),
        ("Fort Lauderdale", 26.1224, -80.1373),
        ("Port St. Lucie",  27.2796, -80.3598),
        ("Cape Coral",      26.5629, -81.9495),
        ("Gainesville",     29.6516, -82.3248),
        ("Ocala",           29.1872, -82.1401),
        ("Pensacola",       30.4213, -87.2169),
        ("Lakeland",        28.0395, -81.9498),
        ("Sarasota",        27.3364, -82.5307),
        ("Daytona Beach",   29.2108, -81.0228),
        ("Palm Bay",        28.0345, -80.5887),
    ],
    "Georgia": [
        ("Atlanta",         33.7490, -84.3880),
        ("Augusta",         33.4735, -82.0105),
        ("Columbus",        32.4610, -84.9877),
        ("Macon",           32.8407, -83.6324),
        ("Savannah",        32.0835, -81.0998),
        ("Athens",          33.9519, -83.3576),
        ("Sandy Springs",   33.9240, -84.3714),
        ("Warner Robins",   32.6130, -83.5996),
        ("Valdosta",        30.8327, -83.2785),
        ("Roswell",         34.0232, -84.3616),
        ("Albany",          31.5785, -84.1557),
        ("Marietta",        33.9526, -84.5499),
        ("Gainesville",     34.2979, -83.8241),
    ],
    "Hawaii": [
        ("Honolulu",        21.3069, -157.8583),
        ("Pearl City",      21.3972, -157.9752),
        ("Hilo",            19.7297, -155.0900),
        ("Kailua",          21.4022, -157.7394),
        ("Waipahu",         21.3858, -158.0097),
        ("Kaneohe",         21.4181, -157.8030),
        ("Kahului",         20.8893, -156.4729),
        ("Mililani",        21.4511, -158.0147),
    ],
    "Idaho": [
        ("Boise",           43.6150, -116.2023),
        ("Meridian",        43.6121, -116.3915),
        ("Nampa",           43.5407, -116.5635),
        ("Idaho Falls",     43.4666, -112.0340),
        ("Pocatello",       42.8713, -112.4455),
        ("Caldwell",        43.6629, -116.6874),
        ("Coeur d'Alene",   47.6777, -116.7805),
        ("Twin Falls",      42.5629, -114.4609),
        ("Lewiston",        46.4165, -117.0177),
        ("Moscow",          46.7324, -117.0002),
    ],
    "Illinois": [
        ("Chicago",         41.8781, -87.6298),
        ("Aurora",          41.7606, -88.3201),
        ("Joliet",          41.5250, -88.0817),
        ("Rockford",        42.2711, -89.0940),
        ("Springfield",     39.7817, -89.6501),
        ("Elgin",           42.0354, -88.2826),
        ("Peoria",          40.6936, -89.5890),
        ("Champaign",       40.1164, -88.2434),
        ("Waukegan",        42.3636, -87.8448),
        ("Bloomington",     40.4842, -88.9937),
        ("Decatur",         39.8403, -88.9548),
        ("Moline",          41.5067, -90.5151),
        ("Quincy",          39.9356, -91.4099),
        ("Carbondale",      37.7273, -89.2168),
        ("Cairo",           37.0050, -89.1765),
    ],
    "Indiana": [
        ("Indianapolis",    39.7684, -86.1581),
        ("Fort Wayne",      41.0793, -85.1394),
        ("Evansville",      37.9716, -87.5711),
        ("South Bend",      41.6764, -86.2520),
        ("Carmel",          39.9784, -86.1180),
        ("Fishers",         39.9567, -85.9680),
        ("Hammond",         41.5834, -87.5000),
        ("Gary",            41.5934, -87.3464),
        ("Muncie",          40.1934, -85.3864),
        ("Lafayette",       40.4167, -86.8753),
        ("Terre Haute",     39.4667, -87.4139),
        ("Kokomo",          40.4864, -86.1336),
    ],
    "Iowa": [
        ("Des Moines",      41.5868, -93.6250),
        ("Cedar Rapids",    42.0084, -91.6441),
        ("Davenport",       41.5236, -90.5776),
        ("Sioux City",      42.4999, -96.4003),
        ("Iowa City",       41.6611, -91.5302),
        ("Waterloo",        42.4928, -92.3426),
        ("Ames",            42.0308, -93.6319),
        ("Dubuque",         42.5006, -90.6648),
        ("Council Bluffs",  41.2619, -95.8608),
        ("Mason City",      43.1536, -93.2010),
    ],
    "Kansas": [
        ("Wichita",         37.6872, -97.3301),
        ("Overland Park",   38.9822, -94.6708),
        ("Kansas City",     39.1155, -94.6268),
        ("Topeka",          39.0489, -95.6780),
        ("Olathe",          38.8814, -94.8191),
        ("Lawrence",        38.9717, -95.2353),
        ("Shawnee",         39.0228, -94.7154),
        ("Manhattan",       39.1836, -96.5717),
        ("Salina",          38.8402, -97.6114),
        ("Hutchinson",      38.0608, -97.9298),
        ("Dodge City",      37.7528, -100.0171),
        ("Garden City",     37.9717, -100.8726),
    ],
    "Kentucky": [
        ("Louisville",      38.2527, -85.7585),
        ("Lexington",       38.0406, -84.5037),
        ("Bowling Green",   36.9903, -86.4436),
        ("Owensboro",       37.7719, -87.1112),
        ("Covington",       39.0837, -84.5086),
        ("Richmond",        37.7479, -84.2947),
        ("Georgetown",      38.2098, -84.5588),
        ("Florence",        38.9989, -84.6268),
        ("Hopkinsville",    36.8656, -87.4886),
        ("Elizabethtown",   37.6940, -85.8591),
        ("Frankfort",       38.2009, -84.8733),
        ("Paducah",         37.0834, -88.6001),
        ("Pikeville",       37.4793, -82.5185),
        ("Hazard",          37.2498, -83.1932),
    ],
    "Louisiana": [
        ("New Orleans",     29.9511, -90.0715),
        ("Baton Rouge",     30.4515, -91.1871),
        ("Shreveport",      32.5252, -93.7502),
        ("Metairie",        29.9949, -90.1562),
        ("Lafayette",       30.2241, -92.0198),
        ("Lake Charles",    30.2266, -93.2174),
        ("Bossier City",    32.5160, -93.7321),
        ("Monroe",          32.5093, -92.1193),
        ("Alexandria",      31.3113, -92.4451),
        ("Houma",           29.5958, -90.7195),
        ("New Iberia",      30.0035, -91.8187),
        ("Natchitoches",    31.7607, -93.0863),
    ],
    "Maine": [
        ("Portland",        43.6591, -70.2568),
        ("Lewiston",        44.1004, -70.2148),
        ("Bangor",          44.8012, -68.7778),
        ("South Portland",  43.6415, -70.2409),
        ("Auburn",          44.0979, -70.2312),
        ("Biddeford",       43.4926, -70.4534),
        ("Augusta",         44.3106, -69.7795),
        ("Saco",            43.5009, -70.4428),
        ("Waterville",      44.5523, -69.6317),
        ("Presque Isle",    46.6811, -68.0158),
    ],
    "Maryland": [
        ("Baltimore",       39.2904, -76.6122),
        ("Columbia",        39.2037, -76.8610),
        ("Germantown",      39.1732, -77.2717),
        ("Silver Spring",   38.9907, -77.0261),
        ("Waldorf",         38.6240, -76.9275),
        ("Glen Burnie",     39.1626, -76.6277),
        ("Ellicott City",   39.2673, -76.7983),
        ("Rockville",       39.0840, -77.1528),
        ("Gaithersburg",    39.1434, -77.2014),
        ("Hagerstown",      39.6418, -77.7199),
        ("Salisbury",       38.3607, -75.5994),
        ("Cumberland",      39.6531, -78.7625),
    ],
    "Massachusetts": [
        ("Boston",          42.3601, -71.0589),
        ("Worcester",       42.2626, -71.8023),
        ("Springfield",     42.1015, -72.5898),
        ("Lowell",          42.6334, -71.3162),
        ("Cambridge",       42.3736, -71.1097),
        ("New Bedford",     41.6362, -70.9342),
        ("Brockton",        42.0834, -71.0184),
        ("Quincy",          42.2529, -71.0023),
        ("Lynn",            42.4668, -70.9495),
        ("Fall River",      41.7015, -71.1550),
        ("Newton",          42.3370, -71.2092),
        ("Lawrence",        42.7070, -71.1631),
        ("Fitchburg",       42.5834, -71.8023),
        ("Barnstable",      41.7003, -70.3002),
        ("Pittsfield",      42.4501, -73.2454),
    ],
    "Michigan": [
        ("Detroit",         42.3314, -83.0458),
        ("Grand Rapids",    42.9634, -85.6681),
        ("Warren",          42.4775, -83.0277),
        ("Sterling Heights", 42.5803, -83.0302),
        ("Ann Arbor",       42.2808, -83.7430),
        ("Lansing",         42.7325, -84.5555),
        ("Flint",           43.0125, -83.6875),
        ("Dearborn",        42.3223, -83.1763),
        ("Livonia",         42.3681, -83.3527),
        ("Southfield",      42.4734, -83.2219),
        ("Kalamazoo",       42.2917, -85.5872),
        ("Saginaw",         43.4195, -83.9508),
        ("Bay City",        43.5945, -83.8888),
        ("Marquette",       46.5436, -87.3954),
        ("Traverse City",   44.7631, -85.6206),
    ],
    "Minnesota": [
        ("Minneapolis",     44.9778, -93.2650),
        ("St. Paul",        44.9537, -93.0900),
        ("Rochester",       44.0121, -92.4802),
        ("Duluth",          46.7867, -92.1005),
        ("Bloomington",     44.8408, -93.3477),
        ("Brooklyn Park",   45.0941, -93.3752),
        ("Plymouth",        45.0105, -93.4555),
        ("Maple Grove",     45.0724, -93.4558),
        ("St. Cloud",       45.5579, -94.1632),
        ("Mankato",         44.1636, -93.9994),
        ("Moorhead",        46.8739, -96.7678),
        ("Bemidji",         47.4736, -94.8803),
        ("Brainerd",        46.3581, -94.2008),
    ],
    "Mississippi": [
        ("Jackson",         32.2988, -90.1848),
        ("Gulfport",        30.3674, -89.0928),
        ("Southaven",       34.9887, -89.9923),
        ("Hattiesburg",     31.3271, -89.2903),
        ("Biloxi",          30.3960, -88.8853),
        ("Meridian",        32.3643, -88.7037),
        ("Tupelo",          34.2576, -88.7034),
        ("Greenville",      33.4098, -91.0629),
        ("Olive Branch",    34.9618, -89.8298),
        ("Horn Lake",       34.9548, -90.0343),
        ("Columbus",        33.4957, -88.4273),
        ("Starkville",      33.4635, -88.8184),
        ("Natchez",         31.5607, -91.4032),
    ],
    "Missouri": [
        ("Kansas City",     39.0997, -94.5786),
        ("St. Louis",       38.6270, -90.1994),
        ("Springfield",     37.2090, -93.2923),
        ("Columbia",        38.9517, -92.3341),
        ("Independence",    39.0911, -94.4155),
        ("Lee's Summit",    38.9108, -94.3822),
        ("O'Fallon",        38.8106, -90.6998),
        ("St. Joseph",      39.7675, -94.8467),
        ("St. Charles",     38.7881, -90.4974),
        ("Cape Girardeau",  37.3059, -89.5181),
        ("Joplin",          37.0842, -94.5133),
        ("Jefferson City",  38.5767, -92.1735),
        ("Poplar Bluff",    36.7567, -90.3929),
    ],
    "Montana": [
        ("Billings",        45.7833, -108.5007),
        ("Missoula",        46.8721, -113.9940),
        ("Great Falls",     47.5002, -111.3008),
        ("Bozeman",         45.6770, -111.0429),
        ("Butte",           46.0038, -112.5348),
        ("Helena",          46.5958, -112.0270),
        ("Kalispell",       48.1920, -114.3168),
        ("Havre",           48.5497, -109.6840),
        ("Miles City",      46.4083, -105.8406),
        ("Glendive",        47.1053, -104.7124),
    ],
    "Nebraska": [
        ("Omaha",           41.2565, -95.9345),
        ("Lincoln",         40.8136, -96.7026),
        ("Bellevue",        41.1370, -95.9145),
        ("Grand Island",    40.9250, -98.3420),
        ("Kearney",         40.6994, -99.0817),
        ("Fremont",         41.4334, -96.4978),
        ("Hastings",        40.5861, -98.3884),
        ("Norfolk",         42.0283, -97.4170),
        ("Columbus",        41.4302, -97.3683),
        ("North Platte",    41.1239, -100.7654),
    ],
    "Nevada": [
        ("Las Vegas",       36.1699, -115.1398),
        ("Henderson",       36.0395, -114.9817),
        ("Reno",            39.5296, -119.8138),
        ("North Las Vegas", 36.1989, -115.1175),
        ("Sparks",          39.5349, -119.7527),
        ("Carson City",     39.1638, -119.7674),
        ("Elko",            40.8324, -115.7631),
        ("Fernley",         39.6080, -119.2523),
        ("Laughlin",        35.1678, -114.5678),
        ("Winnemucca",      40.9730, -117.7353),
    ],
    "New Hampshire": [
        ("Manchester",      42.9956, -71.4548),
        ("Nashua",          42.7654, -71.4676),
        ("Concord",         43.2081, -71.5376),
        ("Derry",           42.8806, -71.3273),
        ("Dover",           43.1979, -70.8737),
        ("Rochester",       43.3045, -70.9762),
        ("Salem",           42.7898, -71.2006),
        ("Laconia",         43.5279, -71.4703),
        ("Berlin",          44.4687, -71.1850),
    ],
    "New Jersey": [
        ("Newark",          40.7357, -74.1724),
        ("Jersey City",     40.7282, -74.0776),
        ("Paterson",        40.9168, -74.1718),
        ("Elizabeth",       40.6640, -74.2107),
        ("Edison",          40.5187, -74.4121),
        ("Woodbridge",      40.5579, -74.2846),
        ("Lakewood",        40.0979, -74.2179),
        ("Toms River",      39.9537, -74.1979),
        ("Hamilton",        40.2171, -74.6982),
        ("Trenton",         40.2171, -74.7429),
        ("Clifton",         40.8584, -74.1640),
        ("Camden",          39.9259, -75.1196),
        ("Atlantic City",   39.3643, -74.4229),
        ("Vineland",        39.4865, -75.0254),
    ],
    "New Mexico": [
        ("Albuquerque",     35.0844, -106.6504),
        ("Las Cruces",      32.3199, -106.7637),
        ("Rio Rancho",      35.2328, -106.6630),
        ("Santa Fe",        35.6870, -105.9378),
        ("Roswell",         33.3943, -104.5230),
        ("Farmington",      36.7281, -108.2087),
        ("Clovis",          34.4048, -103.2052),
        ("Hobbs",           32.7026, -103.1360),
        ("Alamogordo",      32.8995, -105.9603),
        ("Gallup",          35.5281, -108.7426),
        ("Carlsbad",        32.4207, -104.2288),
        ("Espanola",        35.9906, -106.0742),
    ],
    "New York": [
        ("New York City",   40.7128, -74.0060),
        ("Buffalo",         42.8864, -78.8784),
        ("Rochester",       43.1566, -77.6088),
        ("Yonkers",         40.9312, -73.8988),
        ("Syracuse",        43.0481, -76.1474),
        ("Albany",          42.6526, -73.7562),
        ("New Rochelle",    40.9115, -73.7826),
        ("Mount Vernon",    40.9126, -73.8371),
        ("Schenectady",     42.8142, -73.9396),
        ("Utica",           43.1009, -75.2327),
        ("White Plains",    41.0340, -73.7629),
        ("Troy",            42.7284, -73.6918),
        ("Niagara Falls",   43.0962, -79.0377),
        ("Binghamton",      42.0987, -75.9180),
        ("Poughkeepsie",    41.7004, -73.9209),
        ("Plattsburgh",     44.6995, -73.4529),
        ("Watertown",       43.9748, -75.9107),
    ],
    "North Carolina": [
        ("Charlotte",       35.2271, -80.8431),
        ("Raleigh",         35.7796, -78.6382),
        ("Greensboro",      36.0726, -79.7920),
        ("Durham",          35.9940, -78.8986),
        ("Winston-Salem",   36.0999, -80.2442),
        ("Fayetteville",    35.0527, -78.8784),
        ("Cary",            35.7915, -78.7811),
        ("Wilmington",      34.2257, -77.9447),
        ("High Point",      35.9557, -80.0053),
        ("Concord",         35.4088, -80.5795),
        ("Gastonia",        35.2621, -81.1873),
        ("Asheville",       35.5951, -82.5515),
        ("Rocky Mount",     35.9382, -77.7905),
        ("Burlington",      36.0957, -79.4378),
        ("Greenville",      35.6127, -77.3664),
    ],
    "North Dakota": [
        ("Fargo",           46.8772, -96.7898),
        ("Bismarck",        46.8083, -100.7837),
        ("Grand Forks",     47.9253, -97.0329),
        ("Minot",           48.2325, -101.2963),
        ("West Fargo",      46.8748, -96.9003),
        ("Williston",       48.1470, -103.6180),
        ("Dickinson",       46.8792, -102.7896),
        ("Jamestown",       46.9101, -98.7081),
    ],
    "Ohio": [
        ("Columbus",        39.9612, -82.9988),
        ("Cleveland",       41.4993, -81.6944),
        ("Cincinnati",      39.1031, -84.5120),
        ("Toledo",          41.6639, -83.5552),
        ("Akron",           41.0814, -81.5190),
        ("Dayton",          39.7589, -84.1916),
        ("Parma",           41.4048, -81.7229),
        ("Canton",          40.7989, -81.3784),
        ("Youngstown",      41.0998, -80.6495),
        ("Lorain",          41.4523, -82.1824),
        ("Hamilton",        39.3995, -84.5613),
        ("Springfield",     39.9242, -83.8088),
        ("Kettering",       39.6895, -84.1688),
        ("Zanesville",      39.9403, -82.0132),
        ("Chillicothe",     39.3328, -82.9824),
    ],
    "Oklahoma": [
        ("Oklahoma City",   35.4676, -97.5164),
        ("Tulsa",           36.1540, -95.9928),
        ("Norman",          35.2226, -97.4395),
        ("Broken Arrow",    36.0526, -95.7908),
        ("Edmond",          35.6528, -97.4781),
        ("Lawton",          34.6036, -98.3959),
        ("Moore",           35.3395, -97.4867),
        ("Midwest City",    35.4495, -97.3967),
        ("Enid",            36.3956, -97.8784),
        ("Stillwater",      36.1156, -97.0584),
        ("Muskogee",        35.7479, -95.3697),
        ("Shawnee",         35.3270, -96.9253),
        ("Ardmore",         34.1743, -97.1436),
    ],
    "Oregon": [
        ("Portland",        45.5051, -122.6750),
        ("Salem",           44.9429, -123.0351),
        ("Eugene",          44.0521, -123.0868),
        ("Gresham",         45.5023, -122.4306),
        ("Hillsboro",       45.5229, -122.9898),
        ("Beaverton",       45.4871, -122.8037),
        ("Bend",            44.0582, -121.3153),
        ("Medford",         42.3265, -122.8756),
        ("Springfield",     44.0462, -123.0220),
        ("Corvallis",       44.5646, -123.2620),
        ("Roseburg",        43.2165, -123.3417),
        ("Grants Pass",     42.4390, -123.3284),
        ("Pendleton",       45.6721, -118.7886),
    ],
    "Pennsylvania": [
        ("Philadelphia",    39.9526, -75.1652),
        ("Pittsburgh",      40.4406, -79.9959),
        ("Allentown",       40.6023, -75.4714),
        ("Erie",            42.1292, -80.0851),
        ("Reading",         40.3356, -75.9269),
        ("Scranton",        41.4090, -75.6624),
        ("Bethlehem",       40.6259, -75.3705),
        ("Lancaster",       40.0379, -76.3055),
        ("Harrisburg",      40.2732, -76.8839),
        ("Altoona",         40.5187, -78.3947),
        ("York",            39.9626, -76.7277),
        ("Wilkes-Barre",    41.2459, -75.8813),
        ("Chester",         39.8493, -75.3557),
        ("Johnstown",       40.3267, -78.9219),
        ("Hazleton",        40.9584, -75.9746),
    ],
    "Rhode Island": [
        ("Providence",      41.8240, -71.4128),
        ("Cranston",        41.7799, -71.4373),
        ("Warwick",         41.7001, -71.4162),
        ("Pawtucket",       41.8787, -71.3826),
        ("East Providence", 41.8137, -71.3701),
        ("Woonsocket",      41.9926, -71.5148),
    ],
    "South Carolina": [
        ("Columbia",        34.0007, -81.0348),
        ("Charleston",      32.7765, -79.9311),
        ("North Charleston", 32.8546, -79.9748),
        ("Mount Pleasant",  32.8323, -79.8284),
        ("Rock Hill",       34.9249, -81.0251),
        ("Greenville",      34.8526, -82.3940),
        ("Summerville",     33.0185, -80.1756),
        ("Goose Creek",     32.9810, -80.0326),
        ("Hilton Head",     32.2163, -80.7526),
        ("Sumter",          33.9204, -80.3412),
        ("Florence",        34.1954, -79.7626),
        ("Spartanburg",     34.9496, -81.9320),
        ("Conway",          33.8360, -79.0478),
    ],
    "South Dakota": [
        ("Sioux Falls",     43.5446, -96.7311),
        ("Rapid City",      44.0805, -103.2310),
        ("Aberdeen",        45.4647, -98.4865),
        ("Brookings",       44.3114, -96.7984),
        ("Watertown",       44.8994, -97.1148),
        ("Mitchell",        43.7094, -98.0298),
        ("Huron",           44.3633, -98.2148),
        ("Pierre",          44.3683, -100.3510),
    ],
    "Tennessee": [
        ("Memphis",         35.1495, -90.0490),
        ("Nashville",       36.1627, -86.7816),
        ("Knoxville",       35.9606, -83.9207),
        ("Chattanooga",     35.0456, -85.3097),
        ("Clarksville",     36.5298, -87.3595),
        ("Murfreesboro",    35.8456, -86.3903),
        ("Franklin",        35.9251, -86.8689),
        ("Jackson",         35.6145, -88.8139),
        ("Johnson City",    36.3134, -82.3535),
        ("Bartlett",        35.2045, -89.8745),
        ("Kingsport",       36.5484, -82.5618),
        ("Cookeville",      36.1628, -85.5016),
        ("Bristol",         36.5951, -82.1884),
        ("Morristown",      36.2148, -83.2949),
    ],
    "Texas": [
        ("Houston",         29.7604, -95.3698),
        ("San Antonio",     29.4241, -98.4936),
        ("Dallas",          32.7767, -96.7970),
        ("Austin",          30.2672, -97.7431),
        ("Fort Worth",      32.7555, -97.3308),
        ("El Paso",         31.7619, -106.4850),
        ("Arlington",       32.7357, -97.1081),
        ("Corpus Christi",  27.8006, -97.3964),
        ("Plano",           33.0198, -96.6989),
        ("Laredo",          27.5306, -99.4803),
        ("Lubbock",         33.5779, -101.8552),
        ("Garland",         32.9126, -96.6389),
        ("Irving",          32.8140, -96.9489),
        ("Amarillo",        35.2220, -101.8313),
        ("Brownsville",     25.9017, -97.4975),
        ("Waco",            31.5493, -97.1467),
        ("McKinney",        33.1972, -96.6397),
        ("Killeen",         31.1171, -97.7278),
        ("Beaumont",        30.0802, -94.1266),
        ("Wichita Falls",   33.9137, -98.4934),
        ("McAllen",         26.2034, -98.2300),
        ("Midland",         31.9973, -102.0779),
        ("Odessa",          31.8457, -102.3676),
        ("Abilene",         32.4487, -99.7331),
        ("Tyler",           32.3513, -95.3011),
    ],
    "Utah": [
        ("Salt Lake City",  40.7608, -111.8910),
        ("West Valley City", 40.6916, -112.0011),
        ("Provo",           40.2338, -111.6585),
        ("West Jordan",     40.6097, -111.9391),
        ("Orem",            40.2969, -111.6946),
        ("Sandy",           40.5649, -111.8389),
        ("Ogden",           41.2230, -111.9738),
        ("St. George",      37.1041, -113.5841),
        ("Moab",            38.5733, -109.5498),
        ("Price",           39.5993, -110.8107),
    ],
    "Vermont": [
        ("Burlington",      44.4759, -73.2121),
        ("South Burlington", 44.4670, -73.1709),
        ("Rutland",         43.6106, -72.9726),
        ("Barre",           44.1973, -72.5020),
        ("Montpelier",      44.2601, -72.5754),
        ("St. Johnsbury",   44.4192, -72.0182),
        ("Newport",         44.9367, -72.2084),
    ],
    "Virginia": [
        ("Virginia Beach",  36.8529, -75.9780),
        ("Chesapeake",      36.7682, -76.2875),
        ("Norfolk",         36.8508, -76.2859),
        ("Arlington",       38.8799, -77.1068),
        ("Richmond",        37.5407, -77.4360),
        ("Newport News",    37.0871, -76.4730),
        ("Alexandria",      38.8048, -77.0469),
        ("Hampton",         37.0299, -76.3452),
        ("Roanoke",         37.2710, -79.9414),
        ("Portsmouth",      36.8354, -76.2983),
        ("Suffolk",         36.7282, -76.5836),
        ("Lynchburg",       37.4138, -79.1422),
        ("Harrisonburg",    38.4496, -78.8689),
        ("Charlottesville", 38.0293, -78.4767),
        ("Danville",        36.5860, -79.3950),
    ],
    "Washington": [
        ("Seattle",         47.6062, -122.3321),
        ("Spokane",         47.6588, -117.4260),
        ("Tacoma",          47.2529, -122.4443),
        ("Vancouver",       45.6387, -122.6615),
        ("Bellevue",        47.6101, -122.2015),
        ("Kent",            47.3809, -122.2348),
        ("Everett",         47.9790, -122.2021),
        ("Renton",          47.4829, -122.2171),
        ("Spokane Valley",  47.6732, -117.2394),
        ("Kirkland",        47.6815, -122.2087),
        ("Bellingham",      48.7519, -122.4787),
        ("Kennewick",       46.2112, -119.1372),
        ("Yakima",          46.6021, -120.5059),
        ("Walla Walla",     46.0646, -118.3430),
        ("Olympia",         47.0379, -122.9007),
    ],
    "West Virginia": [
        ("Charleston",      38.3498, -81.6326),
        ("Huntington",      38.4193, -82.4452),
        ("Parkersburg",     39.2667, -81.5615),
        ("Morgantown",      39.6295, -79.9559),
        ("Wheeling",        40.0639, -80.7209),
        ("Weirton",         40.4187, -80.5895),
        ("Fairmont",        39.4851, -80.1426),
        ("Martinsburg",     39.4562, -77.9639),
        ("Beckley",         37.7782, -81.1879),
        ("Clarksburg",      39.2806, -80.3445),
        ("Lewisburg",       37.7998, -80.4454),
    ],
    "Wisconsin": [
        ("Milwaukee",       43.0389, -87.9065),
        ("Madison",         43.0731, -89.4012),
        ("Green Bay",       44.5133, -88.0133),
        ("Kenosha",         42.5847, -87.8212),
        ("Racine",          42.7261, -87.7829),
        ("Appleton",        44.2619, -88.4154),
        ("Waukesha",        43.0117, -88.2315),
        ("Oshkosh",         44.0247, -88.5426),
        ("Eau Claire",      44.8113, -91.4985),
        ("Janesville",      42.6828, -89.0187),
        ("La Crosse",       43.8014, -91.2396),
        ("Sheboygan",       43.7508, -87.7145),
        ("Wausau",          44.9591, -89.6301),
    ],
    "Wyoming": [
        ("Cheyenne",        41.1400, -104.8202),
        ("Casper",          42.8666, -106.3131),
        ("Laramie",         41.3114, -105.5911),
        ("Gillette",        44.2911, -105.5022),
        ("Rock Springs",    41.5875, -109.2029),
        ("Sheridan",        44.7972, -106.9563),
        ("Green River",     41.5275, -109.4662),
        ("Evanston",        41.2683, -110.9633),
    ],
    "District of Columbia": [
        ("Washington",      38.9072, -77.0369),
    ],
}


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in km between two lat/lon points."""
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def _safe_float(val) -> float | None:
    try:
        if val is None or (isinstance(val, float) and math.isnan(val)):
            return None
        return float(val)
    except (TypeError, ValueError):
        return None


def _minmax_normalize(series: pd.Series) -> pd.Series:
    """Min-max normalize a pandas Series to [0, 1]. Returns 0.5 if range is zero."""
    lo, hi = series.min(), series.max()
    if hi == lo:
        return pd.Series([0.5] * len(series), index=series.index)
    return (series - lo) / (hi - lo)


def _distribute_machines(scores: pd.Series, total: int) -> list[int]:
    """
    Distribute `total` machines proportionally to scores.
    Rounding remainder is awarded to the highest-scoring sites so the sum
    always equals `total` exactly.
    """
    if scores.sum() == 0:
        per = total // len(scores)
        result = [per] * len(scores)
        result[0] += total - sum(result)
        return result

    raw = scores / scores.sum() * total
    floored = raw.apply(math.floor).astype(int).tolist()
    remainder = total - sum(floored)
    fractions = (raw - raw.apply(math.floor)).tolist()
    indices_by_fraction = sorted(range(len(fractions)), key=lambda i: -fractions[i])
    for i in range(remainder):
        floored[indices_by_fraction[i]] += 1
    return floored


@router.post("/allocate", response_model=AllocationResponse)
async def allocate_machines(req: AllocationRequest):
    """
    Spatial allocation What-If simulator — city-level placement.

    1. Queries oncogrid_allocation_view for state-level Z components.
    2. Applies W weights → composite score → selects top n_sites states.
    3. Distributes total_machines across those states proportionally.
    4. For each allocated state, ranks all candidate cities by a city-level
       composite score that uses state Z_vol/Z_disp + city-specific Z_dist
       (Haversine distance from each city to nearest NCI facility).
    5. Returns the top machines_allocated cities per state as individual dots —
       each dot is a real US city placed at its actual geographic coordinates.

    Dots are therefore geographically meaningful: cities farther from existing
    NCI centers AND in high-burden/high-disparity states rank highest.
    """
    try:
        df = databricks_client.query(_ALLOCATION_SQL)
        if df.empty:
            raise HTTPException(
                status_code=503,
                detail="oncogrid_allocation_view is empty — run 05b_spatial_allocation.py first.",
            )

        # ── State-level normalization ───────────────────────────────────────
        df["z_vol"]  = _minmax_normalize(df["z_vol_raw"].fillna(0))
        df["z_disp"] = _minmax_normalize(df["z_disp_raw"].fillna(0))
        # Distance inverted: farther from facilities → higher allocation need
        df["z_dist"] = 1.0 - _minmax_normalize(df["nearest_facility_dist_km"].fillna(0))

        df["score"] = (
            req.w_vol  * df["z_vol"]
            + req.w_disp * df["z_disp"]
            + req.w_dist * df["z_dist"]
        )

        top = (
            df.sort_values("score", ascending=False)
            .head(req.n_sites)
            .reset_index(drop=True)
        )

        machines = _distribute_machines(top["score"], req.total_machines)

        # ── Fetch NCI facility coordinates for city-distance scoring ────────
        facilities_df = databricks_client.query(_FACILITIES_SQL)
        facility_list = [
            FacilityLocation(
                facility_name=str(r["facility_name"]),
                state=str(r["state"]),
                longitude=float(r["longitude"]),
                latitude=float(r["latitude"]),
            )
            for _, r in facilities_df.iterrows()
        ]
        facility_coords = [(f.latitude, f.longitude) for f in facility_list]

        # ── Pre-compute nearest-facility distance for every candidate city ──
        # Build a flat list (state, city, lat, lon, dist_km) for global normalization.
        selected_states = set(str(row["state"]) for _, row in top.iterrows())
        all_candidate_dists: list[float] = []
        state_city_data: dict[str, list[tuple[str, float, float, float]]] = {}

        for state in selected_states:
            cities = _CITY_CANDIDATES.get(state, [])
            city_rows = []
            for city_name, city_lat, city_lon in cities:
                if facility_coords:
                    dist_km = min(
                        _haversine(city_lat, city_lon, flat, flon)
                        for flat, flon in facility_coords
                    )
                else:
                    dist_km = 0.0
                city_rows.append((city_name, city_lat, city_lon, dist_km))
                all_candidate_dists.append(dist_km)
            state_city_data[state] = city_rows

        dist_min = min(all_candidate_dists) if all_candidate_dists else 0.0
        dist_max = max(all_candidate_dists) if all_candidate_dists else 1.0
        dist_range = dist_max - dist_min or 1.0

        # ── Build per-city allocation dots ──────────────────────────────────
        city_sites: list[AllocatedSite] = []

        for i, (_, row) in enumerate(top.iterrows()):
            state = str(row["state"])
            n_machines = machines[i]
            z_vol_state  = float(row["z_vol"])
            z_disp_state = float(row["z_disp"])
            h3_idx = str(row["h3_index"])
            z_vol_raw  = _safe_float(row.get("z_vol_raw"))
            z_disp_raw = _safe_float(row.get("z_disp_raw"))

            candidates = state_city_data.get(state, [])
            if not candidates:
                # Fallback: return state centroid as single dot
                city_sites.append(AllocatedSite(
                    state=state,
                    city=None,
                    longitude=float(row["longitude"]),
                    latitude=float(row["latitude"]),
                    h3_index=h3_idx,
                    score=round(float(row["score"]), 4),
                    z_vol=round(z_vol_state, 4),
                    z_disp=round(z_disp_state, 4),
                    z_dist=round(float(row["z_dist"]), 4),
                    z_vol_raw=z_vol_raw,
                    z_disp_raw=z_disp_raw,
                    nearest_facility_dist_km=_safe_float(row.get("nearest_facility_dist_km")),
                    machines_allocated=n_machines,
                ))
                continue

            # Score each city: state Z_vol/Z_disp + city-specific Z_dist
            # Z_dist_city: higher = farther from NCI facility = more underserved
            scored: list[tuple[str, float, float, float, float]] = []
            for city_name, city_lat, city_lon, dist_km in candidates:
                z_dist_city = (dist_km - dist_min) / dist_range
                city_score = (
                    req.w_vol  * z_vol_state
                    + req.w_disp * z_disp_state
                    + req.w_dist * z_dist_city
                )
                scored.append((city_name, city_lat, city_lon, dist_km, city_score))

            scored.sort(key=lambda x: -x[4])
            selected = scored[:n_machines]

            for city_name, city_lat, city_lon, dist_km, city_score in selected:
                z_dist_city = (dist_km - dist_min) / dist_range
                city_sites.append(AllocatedSite(
                    state=state,
                    city=city_name,
                    longitude=city_lon,
                    latitude=city_lat,
                    h3_index=h3_idx,
                    score=round(city_score, 4),
                    z_vol=round(z_vol_state, 4),
                    z_disp=round(z_disp_state, 4),
                    z_dist=round(z_dist_city, 4),
                    z_vol_raw=z_vol_raw,
                    z_disp_raw=z_disp_raw,
                    nearest_facility_dist_km=round(dist_km, 1),
                    machines_allocated=n_machines,
                ))

        return AllocationResponse(
            sites=city_sites,
            facilities=facility_list,
            weights={"w_vol": req.w_vol, "w_disp": req.w_disp, "w_dist": req.w_dist},
            total_machines=req.total_machines,
            n_requested=req.n_sites,
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Simulation error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/facilities", response_model=list[FacilityLocation])
async def get_facilities():
    """Return all seeded NCI screening facility locations for map overlay."""
    try:
        df = databricks_client.query(_FACILITIES_SQL)
        return [
            FacilityLocation(
                facility_name=str(r["facility_name"]),
                state=str(r["state"]),
                longitude=float(r["longitude"]),
                latitude=float(r["latitude"]),
            )
            for _, r in df.iterrows()
        ]
    except Exception as e:
        logger.error(f"Facilities error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
