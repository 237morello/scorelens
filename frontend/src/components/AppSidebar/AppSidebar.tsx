import { FileUp, Gauge, Users } from 'lucide-react'
import { NavLink } from 'react-router-dom'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'

import type { NavItem } from './AppSidebar.types'

const NAV_ITEMS: NavItem[] = [
  { label: 'Tableau de bord', to: '/', icon: Gauge, end: true },
  { label: 'Clients', to: '/clients', icon: Users },
  { label: 'Imports', to: '/imports', icon: FileUp },
]

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-sidebar-border/40 border-b">
        <div className="flex items-center gap-2 px-2 py-2">
          <div className="bg-primary text-primary-foreground grid size-7 place-items-center rounded-md font-semibold">
            S
          </div>
          <div className="flex flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="text-sidebar-foreground text-sm font-semibold">ScoreLens</span>
            <span className="text-sidebar-foreground/60 text-[11px]">Scoring crédit</span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <NavLink to={item.to} end={item.end}>
                    {({ isActive }) => (
                      <SidebarMenuButton isActive={isActive} tooltip={item.label}>
                        <item.icon className="size-4" aria-hidden />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    )}
                  </NavLink>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-sidebar-border/40 border-t">
        <div className="text-sidebar-foreground/50 px-2 py-2 text-[11px] group-data-[collapsible=icon]:hidden">
          v0.1 · MVP interne
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
