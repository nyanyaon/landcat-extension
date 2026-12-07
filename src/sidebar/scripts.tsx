import React from 'react'
import {createRoot} from 'react-dom/client'
import SidebarApp from './SidebarApp'
import './styles.css'

const container = document.getElementById('root')
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <SidebarApp />
    </React.StrictMode>
  )
}
