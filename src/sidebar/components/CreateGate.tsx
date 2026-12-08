// Login gates custom-script creation, not the core utility. Every "Create
// script" / "Duplicate" entry point calls `useCreateScript()`; signed-out
// people get a light modal that offers sign-in or their existing scripts.

import React, {createContext, useCallback, useContext, useRef, useState} from 'react'
import {FilePlus2, ListChecks} from 'lucide-react'
import Button from '../../ui/Button'
import {Modal} from '../../ui/Dialog'
import {useAccount} from '../../ui/hooks'
import {useNav} from '../nav'

type Gate = {
  /** Open the wizard, or the sign-in gate when signed out. */
  create: () => void
  /** Run `action` when signed in; otherwise show the gate (sign-in returns to the wizard). */
  requireAccount: (action: () => void) => void
}

const GateContext = createContext<Gate>({create: () => {}, requireAccount: () => {}})
export const useCreateScript = () => useContext(GateContext)

export function CreateGateProvider({children}: {children: React.ReactNode}) {
  const nav = useNav()
  const {account} = useAccount()
  const [open, setOpen] = useState(false)
  const primaryRef = useRef<HTMLButtonElement>(null)

  const requireAccount = useCallback(
    (action: () => void) => {
      if (account) action()
      else setOpen(true)
    },
    [account]
  )
  const create = useCallback(() => requireAccount(() => nav.go({kind: 'create'})), [requireAccount, nav])

  return (
    <GateContext.Provider value={{create, requireAccount}}>
      {children}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create your own automation"
        description="Sign in to save, manage, and safely create your own scripts."
        initialFocus={primaryRef}
        icon={
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <FilePlus2 className="size-[18px]" aria-hidden="true" />
          </span>
        }
        footer={
          <>
            <Button
              ref={primaryRef}
              variant="primary"
              size="lg"
              onClick={() => {
                setOpen(false)
                nav.go({kind: 'signin', next: 'create'})
              }}
            >
              Sign in to create
            </Button>
            <Button
              size="lg"
              onClick={() => {
                setOpen(false)
                nav.go({kind: 'tab', tab: 'library'})
              }}
            >
              <ListChecks aria-hidden="true" />
              Continue without an account
            </Button>
            <p className="m-0 pt-1 text-center text-[12px] text-muted">Running, importing and the sample scripts work without an account.</p>
          </>
        }
      />
    </GateContext.Provider>
  )
}
