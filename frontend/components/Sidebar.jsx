'use client';

import React from 'react';
import { useAuth } from '@/context/AuthContext';
import { usePathname } from 'next/navigation';
import Link from 'next/link';

export default function Sidebar() {
  const { user } = useAuth();
  const pathname = usePathname();

  if (!user) return null;

  const role = user.role;

  const isActive = (href) => {
    if (href === '#') return false;
    if (href === '/dashboard') return pathname === '/dashboard';
    return pathname.startsWith(href);
  };

  const navigation = [
    { name: 'Dashboard', href: '/dashboard', roles: ['student', 'faculty', 'custodian', 'dept_head', 'facility_mgr', 'admin'] },
    { name: 'Resource Catalogue', href: '/resources', badge: 'Live', roles: ['student', 'faculty', 'custodian', 'dept_head', 'facility_mgr', 'admin'] },
    { name: 'My Bookings', href: '/my-bookings', badge: 'Live', roles: ['student', 'faculty', 'custodian', 'dept_head', 'facility_mgr', 'admin'] },
    { name: 'Permission Slips', href: '/permission-slips', badge: 'Official', roles: ['student', 'faculty', 'custodian', 'dept_head', 'facility_mgr', 'admin'] },
    { name: 'Verify Slips', href: '/permission-slips/verify', badge: 'Admin', roles: ['dept_head', 'facility_mgr', 'admin'] },
    { name: 'Timetable Schedule', href: '/timetable', badge: 'Live', roles: ['student', 'faculty', 'dept_head', 'facility_mgr', 'admin'] },
    { name: 'Approvals', href: '/approvals', badge: 'Queue', roles: ['custodian', 'dept_head', 'facility_mgr', 'admin'] },
    { name: 'Check-in / Check-out', href: '/check-in', badge: 'Desk', roles: ['custodian', 'dept_head', 'facility_mgr', 'admin'] },
    { name: 'Maintenance & Downtime', href: '/maintenance', badge: 'Live', roles: ['custodian', 'facility_mgr', 'admin'] },
    { name: 'Consumables & Stock', href: '/consumables', badge: 'Live', roles: ['custodian', 'facility_mgr', 'admin'] },
    { name: 'Analytics & Reporting', href: '/analytics', badge: 'Live', roles: ['custodian', 'dept_head', 'facility_mgr', 'admin'] },
  ];

  const allowedNav = navigation.filter(item => item.roles.includes(role));

  return (
    <aside className="hidden md:flex w-64 bg-[#121214]/88 backdrop-blur-2xl text-white min-h-[calc(100vh-4rem)] p-4 flex-col justify-between shadow-xl shrink-0 border-r border-white/15">
      <div>
        <div className="px-3 py-2 text-[11px] font-semibold text-white/45 uppercase tracking-wider mb-2">
          Campus Portal
        </div>
        <nav className="space-y-1">
          {allowedNav.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
                isActive(item.href)
                  ? 'bg-gradient-to-r from-[#F58220] to-[#FF9A3C] text-white shadow-lg shadow-orange-500/25 font-semibold'
                  : 'text-white/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span>{item.name}</span>
              {item.badge && (
                <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                  isActive(item.href)
                    ? 'bg-black/20 text-white border-white/25'
                    : 'bg-white/10 text-white/85 border-white/10'
                }`}>
                  {item.badge}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </div>

      <div className="p-3.5 bg-white/5 backdrop-blur-md rounded-2xl border border-white/15 text-xs">
        <div className="flex items-center space-x-2 font-semibold text-white mb-1">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>Live Booking Engine</span>
        </div>
        <div className="text-[11px] text-white/65">PostgreSQL Slot Protection</div>
        <div className="mt-2 text-[10px] text-[#FF9A3C] font-medium">Lovely Professional University</div>
      </div>
    </aside>
  );
}
