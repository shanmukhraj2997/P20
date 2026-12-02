'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import ParallaxTilt from '@/components/ParallaxTilt';
import { api } from '@/lib/api';
import Link from 'next/link';

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState({
    total_resources: 0,
    available_resources: 0,
    my_bookings: 0,
    upcoming_bookings: 0,
    system_active_reservations: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login');
    }
  }, [user, loading, router]);

  const loadStats = async () => {
    setStatsLoading(true);
    try {
      const data = await api.dashboardStats();
      setStats(data);
    } catch (err) {
      // Fallback
    } finally {
      setStatsLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadStats();
    }
  }, [user]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#111111] flex items-center justify-center text-[#6B6B6B] text-sm">
        Loading campus session...
      </div>
    );
  }

  const roleDescriptions = {
    student: 'Access classroom bookings, lab schedules, study equipment, and view active reservations.',
    faculty: 'Manage academic lab slots, seminar halls, classroom reservations, and timetable integration.',
    custodian: 'Oversee assigned lab equipment, check-in verifications, and resource maintenance logs.',
    dept_head: 'Approve department resource requests, manage faculty allocations, and review usage reports.',
    facility_mgr: 'Global facility oversight, maintenance downtime scheduling, and consumables inventory.',
    admin: 'Full system administration, user role assignments, permission rules, and audit logs.',
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <div className="flex flex-1">
        <Sidebar />

        <main className="flex-1 p-6 md:p-8 space-y-6 max-w-7xl mx-auto w-full">
          {/* Welcome Parallax Glass Banner */}
          <ParallaxTilt intensity={1.4}>
          <div className="glass-dark rounded-3xl p-6 md:p-7 text-white relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-gradient-to-br from-[#F58220]/30 to-transparent blur-2xl pointer-events-none" />
            <div className="relative z-10">
              <div className="flex flex-wrap items-center gap-2.5 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF9A3C] bg-[#F58220]/20 px-3 py-1 rounded-full border border-[#F58220]/40 backdrop-blur-md">
                  Role: {user.role_display || user.role}
                </span>
                <span className="text-xs text-white/65">Department: {user.department || 'General'}</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Welcome back, {user.first_name || user.username}!</h2>
              <p className="text-white/75 text-xs mt-1.5 max-w-xl leading-relaxed">
                {roleDescriptions[user.role] || 'Campus resource, laboratory and facility management.'}
              </p>
            </div>
          </div>
          </ParallaxTilt>

          {/* Quick Metrics Glass Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <ParallaxTilt intensity={3}>
            <div className="glass-panel p-5 rounded-2xl h-full">
              <div className="text-xs text-[#6B6B6B] font-medium">Total Resources</div>
              <div className="text-2xl font-black text-[#111111] mt-1">
                {statsLoading ? '...' : stats.total_resources}
              </div>
              <div className="text-[11px] text-[#F58220] font-semibold mt-1">
                Campus laboratories & facilities
              </div>
            </div>
            </ParallaxTilt>

            <ParallaxTilt intensity={3}>
            <div className="glass-panel p-5 rounded-2xl h-full">
              <div className="text-xs text-[#6B6B6B] font-medium">Available Resources</div>
              <div className="text-2xl font-black text-emerald-700 mt-1">
                {statsLoading ? '...' : stats.available_resources}
              </div>
              <div className="text-[11px] text-[#6B6B6B] mt-1">
                Ready for immediate reservation
              </div>
            </div>
            </ParallaxTilt>

            <ParallaxTilt intensity={3}>
            <div className="glass-panel p-5 rounded-2xl h-full">
              <div className="text-xs text-[#6B6B6B] font-medium">Upcoming Bookings</div>
              <div className="text-2xl font-black text-[#F58220] mt-1">
                {statsLoading ? '...' : stats.upcoming_bookings}
              </div>
              <div className="text-[11px] text-[#6B6B6B] mt-1">
                Scheduled future slots
              </div>
            </div>
            </ParallaxTilt>

            <ParallaxTilt intensity={3}>
            <div className="glass-panel p-5 rounded-2xl h-full">
              <div className="text-xs text-[#6B6B6B] font-medium">
                {['custodian', 'dept_head', 'facility_mgr', 'admin'].includes(user.role) || user.is_superuser ? 'Pending Reviews' : 'My Reservations'}
              </div>
              <div className="text-2xl font-black text-[#111111] mt-1">
                {statsLoading
                  ? '...'
                  : ['custodian', 'dept_head', 'facility_mgr', 'admin'].includes(user.role) || user.is_superuser
                  ? stats.pending_approvals
                  : stats.my_bookings}
              </div>
              <div className="text-[11px] text-[#6B6B6B] mt-1">
                {['custodian', 'dept_head', 'facility_mgr', 'admin'].includes(user.role) || user.is_superuser ? 'Awaiting authorization review' : 'Total user reservations'}
              </div>
            </div>
            </ParallaxTilt>
          </div>

          {/* Recent Reservations Table/Card */}
          {stats.recent_bookings && stats.recent_bookings.length > 0 && (
            <div className="glass-panel rounded-3xl p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-black/5 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#111111]">Your Recent Activity</h3>
                  <p className="text-xs text-[#6B6B6B]">Most recent campus reservations</p>
                </div>
                <Link href="/my-bookings" className="text-xs font-semibold text-[#F58220] hover:text-[#D96A0B] underline">
                  View All &rarr;
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {stats.recent_bookings.map((rb) => (
                  <div key={rb.id} className="glass-panel-soft p-3.5 rounded-2xl space-y-1 hover:border-[#F58220]/40 transition-colors">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#F58220]">#{rb.id}</span>
                      <span className="capitalize font-semibold text-emerald-800 bg-emerald-50/90 px-2 py-0.5 rounded-full text-[10px] border border-emerald-300">
                        {rb.status}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-[#111111] truncate">{rb.resource_name}</div>
                    <div className="text-[11px] text-[#6B6B6B] truncate">{rb.resource_location}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Flow Actions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ParallaxTilt intensity={2.2}>
            <Link
              href="/resources"
              className="glass-panel p-6 rounded-3xl hover:border-[#F58220]/60 hover:shadow-xl hover:shadow-orange-500/15 transition-all group flex items-center justify-between h-full"
              id="dashboard-browse-btn"
            >
              <div>
                <span className="text-[11px] font-bold text-[#F58220] uppercase tracking-wider">Explore Facilities</span>
                <h3 className="text-base font-bold text-[#111111] group-hover:text-[#F58220] transition-colors mt-0.5">
                  Browse Campus Catalogue &rarr;
                </h3>
                <p className="text-xs text-[#6B6B6B] mt-1">
                  Search laboratories, smart classrooms, conference halls, and equipment.
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-[#FFF3E6] text-[#F58220] flex items-center justify-center font-bold text-lg shrink-0 group-hover:bg-[#F58220] group-hover:text-white transition-colors shadow-xs">
                &rarr;
              </div>
            </Link>
            </ParallaxTilt>

            <ParallaxTilt intensity={2.2}>
            <Link
              href="/my-bookings"
              className="glass-panel p-6 rounded-3xl hover:border-[#111111]/40 hover:shadow-xl transition-all group flex items-center justify-between h-full"
              id="dashboard-my-bookings-btn"
            >
              <div>
                <span className="text-[11px] font-bold text-[#111111] uppercase tracking-wider">Schedule Ledger</span>
                <h3 className="text-base font-bold text-[#111111] group-hover:text-[#F58220] transition-colors mt-0.5">
                  View My Bookings & Manage &rarr;
                </h3>
                <p className="text-xs text-[#6B6B6B] mt-1">
                  Check your scheduled slots, calendar exports, and reservation status.
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-white/80 text-[#111111] border border-white flex items-center justify-center font-bold text-lg shrink-0 group-hover:bg-[#111111] group-hover:text-white transition-colors shadow-xs">
                &rarr;
              </div>
            </Link>
            </ParallaxTilt>

            {/* Approvals Review Shortcut for Staff */}
            {(['custodian', 'dept_head', 'facility_mgr', 'admin'].includes(user.role) || user.is_superuser) && (
              <ParallaxTilt intensity={1.8} className="md:col-span-2">
              <Link
                href="/approvals"
                className="glass-panel p-6 rounded-3xl hover:border-[#F58220]/60 hover:shadow-xl hover:shadow-orange-500/15 transition-all group flex items-center justify-between"
                id="dashboard-approvals-btn"
              >
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-[11px] font-bold text-[#F58220] uppercase tracking-wider">Staff Jurisdiction</span>
                    {stats.pending_approvals > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-300">
                        {stats.pending_approvals} Pending Action
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-[#111111] group-hover:text-[#F58220] transition-colors mt-0.5">
                    Review Pending Booking Approvals &rarr;
                  </h3>
                  <p className="text-xs text-[#6B6B6B] mt-1">
                    Process reservation requests requiring custodian authorization or department review.
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-[#FFF3E6] text-[#F58220] flex items-center justify-center font-bold text-lg shrink-0 group-hover:bg-[#F58220] group-hover:text-white transition-colors shadow-xs">
                  &rarr;
                </div>
              </Link>
              </ParallaxTilt>
            )}
          </div>

          {/* Conflict Protection Banner */}
          <div className="glass-panel rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center space-x-2 text-xs font-bold text-emerald-800 uppercase tracking-wider mb-1">
                <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                <span>Zero Double-Booking Guarantee</span>
              </div>
              <h4 className="text-sm font-bold text-[#111111]">PostgreSQL Range Exclusion Conflict Enforcement</h4>
              <p className="text-xs text-[#6B6B6B] mt-1 max-w-2xl">
                Concurrent booking overlap protection is enforced at the database layer via <code className="text-[#F58220] bg-white/80 border border-orange-200/70 px-1.5 py-0.5 rounded font-mono text-[11px]">btree_gist</code> on active time ranges.
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block text-xs font-mono font-bold text-emerald-900 bg-emerald-50/90 border border-emerald-300 px-3 py-1.5 rounded-xl shadow-2xs">
                EXCLUDE USING gist
              </span>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
