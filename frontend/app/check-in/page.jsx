'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import StatusBadge from '@/components/StatusBadge';
import LoadingState from '@/components/LoadingState';
import EmptyState from '@/components/EmptyState';
import { api } from '@/lib/api';

export default function CheckInDeskPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  // Filter & Search states
  const [activeTab, setActiveTab] = useState('eligible'); // 'eligible', 'pending', 'checked_in', 'completed', 'all'
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState(() => new Date().toISOString().split('T')[0]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Authorization check
  const isAuthorized = user && (
    ['custodian', 'facility_mgr', 'admin', 'dept_head'].includes(user.role) || user.is_superuser
  );

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  const fetchBookings = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (dateFilter) params.date = dateFilter;
      if (activeTab === 'pending') {
        params.status = 'approved';
      } else if (activeTab === 'checked_in') {
        params.status = 'checked_in';
      } else if (activeTab === 'completed') {
        params.status = 'completed';
      } else if (activeTab === 'no_show') {
        params.status = 'no_show';
      } else if (activeTab === 'eligible') {
        params.status = 'eligible';
      }
      if (searchQuery.trim()) {
        params.search = searchQuery.trim();
      }

      const data = await api.bookings.checkInDashboard(params);
      setBookings(data);
    } catch (err) {
      setError(err.message || 'Failed to fetch check-in dashboard bookings.');
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, activeTab, dateFilter, searchQuery]);

  useEffect(() => {
    if (isAuthorized) {
      fetchBookings();
    }
  }, [isAuthorized, fetchBookings]);

  // Handle Manual Check-In
  const handleCheckIn = async (booking, force = true) => {
    setActionLoadingId(booking.id);
    setFeedback(null);
    try {
      const resp = await api.bookings.checkIn(booking.id, { force });
      setFeedback({
        type: 'success',
        message: resp.message || `Check-in recorded for Booking #${booking.id} (${booking.resource_name}).`
      });
      // Refresh list to update state
      await fetchBookings();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Failed to check in booking.'
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Manual Check-Out
  const handleCheckOut = async (booking) => {
    setActionLoadingId(booking.id);
    setFeedback(null);
    try {
      const resp = await api.bookings.checkOut(booking.id);
      setFeedback({
        type: 'success',
        message: resp.message || `Check-out recorded for Booking #${booking.id} (${booking.resource_name}). Room marked completed.`
      });
      await fetchBookings();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Failed to check out booking.'
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  if (authLoading) return <LoadingState />;

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <div className="flex flex-1">
          <Sidebar />
          <main className="flex-1 p-8 flex items-center justify-center">
            <div className="glass-panel p-8 rounded-3xl text-center max-w-md border-rose-200/80">
              <h2 className="text-xl font-bold text-rose-700 mb-2">Access Denied</h2>
              <p className="text-sm text-[#6B6B6B]">
                Check-in and Check-out Desk operations require Custodian, Department Head, Facility Manager, or Administrator privileges.
              </p>
            </div>
          </main>
        </div>
      </div>
    );
  }

  // Dashboard Summary Metrics
  const totalCount = bookings.length;
  const pendingCheckInCount = bookings.filter(b => ['approved', 'confirmed'].includes(b.status)).length;
  const currentlyOccupiedCount = bookings.filter(b => b.status === 'checked_in').length;
  const completedCount = bookings.filter(b => b.status === 'completed').length;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <div className="flex flex-1">
        <Sidebar />
        <main className="flex-1 p-6 md:p-8 space-y-6 max-w-7xl mx-auto w-full">
          {/* Header */}
          <div className="glass-dark rounded-3xl p-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  University Check-in & Check-out Desk
                </h1>
                <span className="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2.5 py-0.5 rounded-full font-medium">
                  Live Attendance
                </span>
              </div>
              <p className="text-xs md:text-sm text-white/70 mt-1">
                Verify campus room occupancy, record attendee check-in arrival, and process timely check-outs.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <label className="text-xs text-white/75 font-medium">Filter Date:</label>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="bg-white/10 backdrop-blur-md border border-white/20 text-white text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-[#F58220]"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="bg-white/10 hover:bg-white/20 text-white/90 text-xs font-medium px-3 py-2 rounded-xl transition cursor-pointer"
                >
                  All Dates
                </button>
              )}
              <button
                onClick={fetchBookings}
                className="bg-white/15 hover:bg-white/25 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition cursor-pointer"
              >
                Refresh
              </button>
            </div>
          </div>

          {/* Feedback Alert */}
          {feedback && (
            <div
              className={`p-4 rounded-2xl border backdrop-blur-md flex items-center justify-between text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50/90 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50/90 border-rose-300 text-rose-800'
              }`}
            >
              <span>{feedback.message}</span>
              <button
                onClick={() => setFeedback(null)}
                className="text-xs underline ml-4 hover:opacity-80 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="glass-panel rounded-2xl p-4">
              <div className="text-xs text-[#6B6B6B] uppercase font-semibold">Total Filtered</div>
              <div className="text-2xl font-black text-[#111111] mt-1">{totalCount}</div>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <div className="text-xs text-[#D96A0B] uppercase font-semibold">Awaiting Check-in</div>
              <div className="text-2xl font-black text-[#F58220] mt-1">{pendingCheckInCount}</div>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <div className="text-xs text-emerald-700 uppercase font-semibold">Currently Occupied</div>
              <div className="text-2xl font-black text-emerald-700 mt-1">{currentlyOccupiedCount}</div>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <div className="text-xs text-indigo-700 uppercase font-semibold">Checked Out / Completed</div>
              <div className="text-2xl font-black text-indigo-700 mt-1">{completedCount}</div>
            </div>
          </div>

          {/* Controls: Search and Tabs */}
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 glass-panel p-4 rounded-2xl">
            {/* Status Tabs */}
            <div className="flex items-center gap-1 bg-white/60 p-1 rounded-xl border border-black/5 w-full md:w-auto overflow-x-auto">
              {[
                { id: 'eligible', label: 'All Eligible' },
                { id: 'pending', label: 'Pending Check-In' },
                { id: 'checked_in', label: 'Currently Occupied' },
                { id: 'completed', label: 'Completed' },
                { id: 'no_show', label: 'No Show' },
                { id: 'all', label: 'All Statuses' },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id === 'no_show') {
                      setDateFilter('');
                    }
                  }}
                  className={`text-xs px-3.5 py-1.5 rounded-lg font-semibold transition whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-gradient-to-r from-[#F58220] to-[#FF9A3C] text-white shadow'
                      : 'text-[#6B6B6B] hover:text-[#111111] hover:bg-white/70'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative w-full md:w-72">
              <input
                type="text"
                placeholder="Search user, room, booking ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/80 border border-white/95 text-[#111111] placeholder-[#6B6B6B] text-xs rounded-xl pl-3 pr-8 py-2.5 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-[#6B6B6B] hover:text-[#111111] text-xs cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Bookings Table */}
          {loading ? (
            <div className="glass-panel rounded-3xl p-12 text-center text-[#6B6B6B] text-xs">Loading desk bookings...</div>
          ) : error ? (
            <div className="p-6 bg-rose-50/90 border border-rose-300 rounded-2xl text-rose-800 text-sm">
              {error}
            </div>
          ) : bookings.length === 0 ? (
            <EmptyState
              title="No Bookings Found"
              description="No bookings match your current filter parameters or date selection."
            />
          ) : (
            <div className="glass-panel rounded-3xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#4B5563]">
                  <thead className="bg-white/60 text-[#111111] uppercase font-bold text-[11px] border-b border-black/5">
                    <tr>
                      <th className="px-4 py-3.5">Booking</th>
                      <th className="px-4 py-3.5">User / Teacher</th>
                      <th className="px-4 py-3.5">Resource / Room</th>
                      <th className="px-4 py-3.5">Schedule Time</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Attendance Timeline</th>
                      <th className="px-4 py-3.5 text-right">Desk Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 font-normal">
                    {bookings.map((b) => {
                      const isCheckedIn = b.status === 'checked_in';
                      const isEligibleCheckIn = ['approved', 'confirmed'].includes(b.status);
                      const isOfficial = b.source === 'official_permission';

                      const formatTime = (iso) => {
                        if (!iso) return '-';
                        return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                      };

                      const formatDate = (iso) => {
                        if (!iso) return '-';
                        return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
                      };

                      return (
                        <tr key={b.id} className="hover:bg-white/60 transition">
                          <td className="px-4 py-3.5 font-mono font-bold text-[#111111]">
                            <div className="flex items-center gap-1.5">
                              <span>#{b.id}</span>
                            </div>
                            {isOfficial && (
                              <div className="mt-1">
                                <span className="inline-block bg-purple-100 text-purple-800 border border-purple-300 text-[9px] px-1.5 py-0.5 rounded font-semibold tracking-wider">
                                  OFFICIAL ALLOCATION
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-[#111111]">{b.requester_name || b.requester?.username}</div>
                            <div className="text-[11px] text-[#6B6B6B] capitalize">{b.requester_role || b.requester?.role}</div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-[#111111]">{b.resource_name}</div>
                            <div className="text-[11px] text-[#6B6B6B]">{b.resource_location || 'Campus Facility'}</div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="text-[#111111] font-medium">{formatDate(b.start_time)}</div>
                            <div className="text-[11px] text-[#6B6B6B]">
                              {formatTime(b.start_time)} – {formatTime(b.end_time)}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusBadge status={b.status} display={b.status_display} />
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-[#6B6B6B]">
                            {b.checked_in_at && (
                              <div className="text-emerald-700 font-medium">
                                In: {new Date(b.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                {b.checked_in_by_name && <span className="text-[#6B6B6B]"> ({b.checked_in_by_name})</span>}
                              </div>
                            )}
                            {b.checked_out_at && (
                              <div className="text-indigo-700 font-medium mt-0.5">
                                Out: {new Date(b.checked_out_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                {b.checked_out_by_name && <span className="text-[#6B6B6B]"> ({b.checked_out_by_name})</span>}
                              </div>
                            )}
                            {b.status === 'no_show' && !b.checked_in_at && (
                              <div className="text-amber-800 font-medium">
                                Auto-Released (No Show)
                                {b.no_show_at && (
                                  <span className="text-[#6B6B6B]">
                                    {' '}at {new Date(b.no_show_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                )}
                              </div>
                            )}
                            {!b.checked_in_at && !b.checked_out_at && b.status !== 'no_show' && (
                              <span className="text-[#94A3B8] italic">Not checked in</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            {isEligibleCheckIn && (
                              <button
                                onClick={() => handleCheckIn(b)}
                                disabled={actionLoadingId === b.id}
                                className="bg-[#F58220] hover:bg-[#D96A0B] disabled:opacity-50 text-white font-semibold px-3.5 py-1.5 rounded-xl text-xs transition shadow cursor-pointer"
                              >
                                {actionLoadingId === b.id ? 'Checking In...' : 'Check In'}
                              </button>
                            )}

                            {isCheckedIn && (
                              <button
                                onClick={() => handleCheckOut(b)}
                                disabled={actionLoadingId === b.id}
                                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold px-3.5 py-1.5 rounded-xl text-xs transition shadow cursor-pointer"
                              >
                                {actionLoadingId === b.id ? 'Checking Out...' : 'Check Out'}
                              </button>
                            )}

                            {!isEligibleCheckIn && !isCheckedIn && (
                              <span className="text-[#94A3B8] text-[11px] italic">No action</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
