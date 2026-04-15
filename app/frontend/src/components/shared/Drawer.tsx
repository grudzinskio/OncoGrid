import { Dialog, DialogPanel, DialogTitle, Transition } from '@headlessui/react'
import { Fragment } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../utils/cn'

export default function Drawer({
  open,
  onClose,
  title,
  theme,
  children,
  widthClassName = 'w-[28rem]',
}: {
  open: boolean
  onClose: () => void
  title: string
  theme: 'dark' | 'light'
  children: React.ReactNode
  widthClassName?: string
}) {
  const isDark = theme === 'dark'
  return (
    <Transition show={open} as={Fragment}>
      <Dialog onClose={onClose} className="relative z-[60]">
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/40" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-hidden">
          <div className="absolute inset-0 overflow-hidden">
            <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
              <Transition.Child
                as={Fragment}
                enter="transform transition ease-out duration-200"
                enterFrom="translate-x-full"
                enterTo="translate-x-0"
                leave="transform transition ease-in duration-150"
                leaveFrom="translate-x-0"
                leaveTo="translate-x-full"
              >
                <DialogPanel
                  className={cn(
                    'pointer-events-auto h-full',
                    widthClassName,
                    isDark ? 'bg-slate-950 text-white border-l border-slate-800' : 'bg-white text-slate-900 border-l border-slate-200',
                  )}
                >
                  <div className={cn('h-full flex flex-col', isDark ? '' : '')}>
                    <div className={cn('flex items-center justify-between px-4 py-3 border-b', isDark ? 'border-slate-800' : 'border-slate-200')}>
                      <DialogTitle as="h3" className="text-sm font-semibold">
                        {title}
                      </DialogTitle>
                      <button
                        onClick={onClose}
                        className={cn(
                          'inline-flex items-center justify-center w-8 h-8 rounded-md transition-colors',
                          isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100',
                        )}
                        aria-label="Close"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4">{children}</div>
                  </div>
                </DialogPanel>
              </Transition.Child>
            </div>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}

