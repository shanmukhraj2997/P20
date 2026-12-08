'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import StatusBadge from '@/components/StatusBadge';
import LoadingState from '@/components/LoadingState';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import ConfirmModal from '@/components/ConfirmModal';
import { api } from '@/lib/api';
import Link from 'next/link';

export default function MyBookingsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [bookings, setBookings] = useState([]);
  const [manageBookings, setManageBookings] = useState([]);
  const [activeTab, setActiveTab] = useState('my'); // 'my' or 'staff'
  const [statusFilter, setStatusFilter] = useState('all');
  const [timelineFilter, setTimelineFilter] = useState('all'); // 'all', 'upcoming', 'past'
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionMsg, setActionMsg] = useState(null);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Cancellation Modal State
  const [cancellingBooking, setCancellingBooking] = useState(null);
  const [cancellingLoading, setCancellingLoading] = useState(false);
  const [cancelSeries, setCancelSeries] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  const isStaffRole = user && (['custodian', 'dept_head', 'facility_mgr', 'admin'].includes(user.role) || user.is_superuser);

  const fetchBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.bookings.list();
      setBookings(data);

      if (isStaffRole) {
        const staffData = await api.bookings.manage().catch(() => []);
        setManageBookings(staffData);
      }
    } catch (err) {
      setError(err.message || 'Failed to load bookings.');
    } finally {
      setLoading(false);
    }
  }, [isStaffRole]);

  useEffect(() => {
    if (user) {
      fetchBookings();
    }
  }, [user, fetchBookings]);

  const confirmCancel = async () => {
    if (!cancellingBooking) return;
    setCancellingLoading(true);
    try {
      await api.bookings.cancel(cancellingBooking.id, cancelSeries);
      setActionMsg(
        cancelSeries
          ? `All bookings in recurring series #${cancellingBooking.series} successfully cancelled.`
          : `Booking #${cancellingBooking.id} successfully cancelled. PostgreSQL time slot released.`
      );
      setCancellingBooking(null);
      setCancelSeries(false);
      fetchBookings();
      setTimeout(() => setActionMsg(null), 4000);
    } catch (err) {
      alert(err.message || 'Failed to cancel booking.');
    } finally {
      setCancellingLoading(false);
    }
  };

  const triggerBlobDownload = (blob, filename) => {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleExportAllIcs = async () => {
    try {
      const blob = await api.bookings.downloadAllIcs();
      triggerBlobDownload(blob, 'campus_bookings.ics');
    } catch (err) {
      alert(err.message || 'Failed to export calendar file.');
    }
  };

  const handleExportBookingIcs = async (bookingId) => {
    try {
      const blob = await api.bookings.downloadBookingIcs(bookingId);
      triggerBlobDownload(blob, `booking_${bookingId}.ics`);
    } catch (err) {
      alert(err.message || 'Failed to export booking calendar file.');
    }
  };

  const handleCheckIn = async (b) => {
    setActionLoadingId(b.id);
    try {
      const resp = await api.bookings.checkIn(b.id);
      setActionMsg(resp.message || `Booking #${b.id} checked in successfully!`);
      fetchBookings();
      setTimeout(() => setActionMsg(null), 3500);
    } catch (err) {
      alert(err.message || 'Check-in failed');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCheckOut = async (b) => {
    setActionLoadingId(b.id);
    try {
      const resp = await api.bookings.checkOut(b.id);
      setActionMsg(resp.message || `Booking #${b.id} checked out successfully!`);
      fetchBookings();
      setTimeout(() => setActionMsg(null), 3500);
    } catch (err) {
      alert(err.message || 'Check-out failed');
    } finally {
      setActionLoadingId(null);
    }
  };

  const currentList = activeTab === 'staff' ? manageBookings : bookings;

  const filteredBookings = currentList.filter((b) => {
    if (statusFilter !== 'all' && b.status !== statusFilter) {
      return false;
    }
    if (timelineFilter === 'upcoming') {
      if (!b.end_time) return false;
      if (!(new Date(b.end_time) >= new Date() && b.status !== 'cancelled')) return false;
    } else if (timelineFilter === 'past') {
      if (b.end_time && !(new Date(b.end_time) < new Date() || b.status === 'cancelled')) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const qNoHash = q.replace(/^#/, '');
      const matchesId = String(b.id) === qNoHash || `#${b.id}`.includes(q);
      const matchesUser = (b.requester_username || '').toLowerCase().includes(q)
        || (b.requester_name || '').toLowerCase().includes(q);
      const matchesResource = (b.resource_name || '').toLowerCase().includes(q);
      const matchesPurpose = (b.purpose || '').toLowerCase().includes(q);
      if (!matchesId && !matchesUser && !matchesResource && !matchesPurpose) {
        return false;
      }
    }
    return true;
  });

  const formatDateRange = (startStr, endStr) => {
    if (!startStr || !endStr) return { date: 'N/A', time: 'N/A' };
    const s = new Date(startStr);
    const e = new Date(endStr);
    const date = s.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    const startTime = s.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const endTime = e.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    return { date, time: `${startTime} - ${endTime}` };
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#111111] flex items-center justify-center text-[#6B6B6B] text-sm">
        Authenticating session...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <div className="flex flex-1">
        <Sidebar />

        <main className="flex-1 p-6 md:p-8 space-y-6 max-w-7xl mx-auto w-full">
          {/* Top Header Banner */}
          <div className="glass-panel p-6 rounded-3xl flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center space-x-2 text-xs text-[#F58220] font-bold uppercase tracking-wider mb-1">
                <span>Reservation Ledger</span>
                <span>•</span>
                <span>My Schedule</span>
              </div>
              <h2 className="text-2xl font-extrabold text-[#111111] tracking-tight">Campus Bookings & Reservations</h2>
              <p className="text-xs text-[#6B6B6B] mt-1">
                View active resource reservations, review schedule status, or cancel booked slots.
              </p>
            </div>

            <Link
              href="/resources"
              className="px-5 py-2.5 bg-gradient-to-r from-[#FF7B3D] via-[#F58220] to-[#FFA048] hover:opacity-95 text-white text-xs font-bold rounded-2xl shadow-lg shadow-orange-500/25 transition-all shrink-0 text-center focus:ring-2 focus:ring-[#F58220]"
            >
              + New Resource Booking
            </Link>
          </div>

          {actionMsg && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold shadow-2xs flex items-center space-x-2">
              <svg className="w-5 h-5 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              </svg>
              <span>{actionMsg}</span>
            </div>
          )}

          {/* Navigation Tabs & Filter Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 glass-panel p-4 rounded-2xl">
            {/* View Switcher Tabs (My Bookings vs Staff Management) */}
            <div className="flex flex-wrap items-center gap-2 border-b md:border-b-0 border-[#E5E5E5] pb-2 md:pb-0">
              <button
                onClick={() => setActiveTab('my')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'my'
                    ? 'bg-[#F58220] text-white shadow-xs'
                    : 'text-[#111111] hover:bg-[#F5F5F5]'
                }`}
                id="my-bookings-tab"
              >
                My Reservations ({bookings.length})
              </button>

              {/* Export All ICS Button */}
              <button
                type="button"
                onClick={handleExportAllIcs}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-[#F5F5F5] hover:bg-[#FFF3E6] text-[#111111] hover:text-[#D96A0B] border border-[#E5E5E5] hover:border-[#F58220] rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                id="export-all-ics-btn"
                title="Download .ics calendar of all bookings"
              >
                <svg className="w-4 h-4 text-[#6B6B6B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                <span>Export (.ics)</span>
              </button>

              {isStaffRole && (
                <button
                  onClick={() => setActiveTab('staff')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'staff'
                      ? 'bg-[#F58220] text-white shadow-xs'
                      : 'text-[#111111] hover:bg-[#F5F5F5]'
                  }`}
                  id="staff-manage-tab"
                >
                  Staff Management ({manageBookings.length})
                </button>
              )}
            </div>

            {/* Timeline, Status & Search Filters */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search username, name, or booking ID..."
                  className="w-56 sm:w-64 pl-3 pr-7 py-1.5 bg-[#F5F5F5] border border-[#E5E5E5] rounded-lg text-xs text-[#111111] placeholder-[#6B6B6B] focus:outline-none focus:ring-2 focus:ring-[#F58220]"
                  id="bookings-search-input"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1.5 text-[#6B6B6B] hover:text-[#111111] text-xs cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>
              {/* Timeline segment */}
              <div className="flex items-center space-x-1 bg-[#F5F5F5] p-1 rounded-xl border border-[#E5E5E5]">
                <button
                  onClick={() => setTimelineFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    timelineFilter === 'all' ? 'bg-white font-bold text-[#111111] shadow-2xs' : 'text-[#6B6B6B] hover:text-[#111111]'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setTimelineFilter('upcoming')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    timelineFilter === 'upcoming' ? 'bg-white font-bold text-[#111111] shadow-2xs' : 'text-[#6B6B6B] hover:text-[#111111]'
                  }`}
                >
                  Upcoming
                </button>
                <button
                  onClick={() => setTimelineFilter('past')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    timelineFilter === 'past' ? 'bg-white font-bold text-[#111111] shadow-2xs' : 'text-[#6B6B6B] hover:text-[#111111]'
                  }`}
                >
                  Past
                </button>
              </div>

              {/* Status Filter */}
              <div className="flex items-center space-x-1.5">
                <span className="text-[#6B6B6B] font-medium text-[11px]">Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 bg-[#F5F5F5] border border-[#E5E5E5] rounded-lg text-xs text-[#111111] focus:outline-none focus:ring-2 focus:ring-[#F58220]"
                  id="booking-status-filter"
                >
                  <option value="all">All Statuses</option>
                  <option value="approved">Approved</option>
                  <option value="checked_in">Checked In</option>
                  <option value="pending">Pending</option>
                  <option value="no_show">No Show</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              {isStaffRole && (
                <Link
                  href="/check-in"
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-[#FFF3E6] hover:bg-[#F58220] text-[#D96A0B] hover:text-white border border-[#F58220]/40 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  id="staff-scan-button"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                  </svg>
                  <span>Desk Check-In</span>
                </Link>
              )}
            </div>
          </div>

          {/* Bookings Content State */}
          {loading ? (
            <LoadingState count={4} />
          ) : error ? (
            <ErrorState error={error} onRetry={fetchBookings} />
          ) : filteredBookings.length === 0 ? (
            <EmptyState
              title="No Bookings Found"
              message={
                statusFilter !== 'all'
                  ? `No bookings found with status '${statusFilter}'.`
                  : "You currently have no active or past campus resource bookings."
              }
            />
          ) : (
            <div className="space-y-4">
              {filteredBookings.map((b) => {
                const { date, time } = formatDateRange(b.start_time, b.end_time);
                const isCancelled = b.status === 'cancelled';

                return (
                  <div
                    key={b.id}
                    className={`glass-panel rounded-3xl p-6 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isCancelled ? 'opacity-70' : 'hover:border-[#F58220]/60 hover:shadow-xl hover:shadow-orange-500/10'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center space-x-2 gap-y-1">
                        <span className="text-xs font-bold text-[#F58220] bg-[#FFF3E6] px-2.5 py-0.5 rounded-md border border-[#F58220]/30">
                          Booking #{b.id}
                        </span>
                        <StatusBadge status={b.status} display={b.status_display} />
                        {b.source === 'official_permission' && (
                          <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-300">
                            OFFICIAL UNIVERSITY ALLOCATION
                          </span>
                        )}
                        {b.series && (
                          <span className="text-[10px] font-bold text-[#111111] bg-[#F5F5F5] px-2 py-0.5 rounded-md border border-[#E5E5E5]">
                            Series #{b.series}
                          </span>
                        )}
                        {b.kind === 'timetable' && (
                          <span className="text-[10px] font-bold text-[#111111] bg-[#F5F5F5] px-2 py-0.5 rounded-md border border-[#E5E5E5]">
                            Timetable Hold
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-[#111111]">{b.resource_name}</h3>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#6B6B6B]">
                        <span className="flex items-center space-x-1">
                          <svg className="w-4 h-4 text-[#6B6B6B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          </svg>
                          <span>{b.resource_location}</span>
                        </span>

                        <span className="flex items-center space-x-1">
                          <svg className="w-4 h-4 text-[#6B6B6B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                          <span className="font-semibold text-[#111111]">{date}</span>
                        </span>

                        <span className="flex items-center space-x-1">
                          <svg className="w-4 h-4 text-[#6B6B6B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          <span className="font-semibold text-[#111111]">{time}</span>
                        </span>
                      </div>

                      <p className="text-xs text-[#6B6B6B] italic">Purpose: "{b.purpose}"</p>
                      {b.status === 'no_show' && (
                        <div className="mt-1.5 inline-flex items-start gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                          <span className="font-bold uppercase tracking-wide shrink-0">NO SHOW:</span>
                          <span>
                            Automatically released because check-in was not completed within the permitted grace period
                            {b.no_show_at ? ` (released at ${new Date(b.no_show_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})` : ''}.
                            The remaining slot time is available to other users.
                          </span>
                        </div>
                      )}
                      {activeTab === 'staff' && (
                        <p className="text-xs text-[#F58220] font-medium">
                          Requester: {b.requester_name} ({b.requester_role})
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {/* Check-In Action Button */}
                      {['approved', 'confirmed'].includes(b.status) && b.kind !== 'timetable' && (
                        <button
                          onClick={() => handleCheckIn(b)}
                          disabled={actionLoadingId === b.id}
                          className="px-3 py-2 text-xs font-bold rounded-xl transition-all flex items-center space-x-1.5 border shadow-2xs bg-[#FFF3E6] text-[#D96A0B] border-[#F58220]/40 hover:bg-[#F58220] hover:text-white cursor-pointer"
                          id={`checkin-${b.id}`}
                        >
                          <span>{actionLoadingId === b.id ? 'Checking In...' : 'Check In'}</span>
                        </button>
                      )}

                      {/* Check-Out Action Button */}
                      {b.status === 'checked_in' && (
                        <button
                          onClick={() => handleCheckOut(b)}
                          disabled={actionLoadingId === b.id}
                          className="px-3 py-2 text-xs font-bold rounded-xl transition-all flex items-center space-x-1.5 border shadow-2xs bg-indigo-50 text-indigo-700 border-indigo-300 hover:bg-indigo-600 hover:text-white cursor-pointer"
                          id={`checkout-${b.id}`}
                        >
                          <span>{actionLoadingId === b.id ? 'Checking Out...' : 'Check Out'}</span>
                        </button>
                      )}

                      <Link
                        href={`/resources/${b.resource}/availability`}
                        className="px-3.5 py-2 bg-[#F5F5F5] hover:bg-white text-[#111111] border border-[#E5E5E5] text-xs font-semibold rounded-xl transition-all"
                      >
                        Calendar
                      </Link>

                      {/* Add to Calendar (.ics) export */}
                      <button
                        type="button"
                        onClick={() => handleExportBookingIcs(b.id)}
                        className="px-3 py-2 bg-[#F5F5F5] hover:bg-white text-[#111111] border border-[#E5E5E5] text-xs font-semibold rounded-xl transition-all flex items-center space-x-1 cursor-pointer"
                        id={`export-ics-${b.id}`}
                        title="Add to Calendar (.ics)"
                      >
                        <svg className="w-3.5 h-3.5 text-[#6B6B6B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        <span>Add to Calendar</span>
                      </button>

                      {!isCancelled && b.status !== 'checked_in' && b.status !== 'completed' && b.status !== 'no_show' && b.status !== 'rejected' && (
                        <button
                          onClick={() => setCancellingBooking(b)}
                          className="px-3.5 py-2 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 hover:border-transparent text-xs font-bold rounded-xl transition-all cursor-pointer"
                          id={`cancel-booking-${b.id}`}
                        >
                          Cancel Booking
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Cancellation Confirmation Modal */}
          <ConfirmModal
            isOpen={Boolean(cancellingBooking)}
            title="Cancel Campus Reservation?"
            message={
              cancellingBooking
                ? `Are you sure you want to cancel Booking #${cancellingBooking.id} for "${cancellingBooking.resource_name}"? The time slot will immediately be released on PostgreSQL for other users.`
                : ''
            }
            confirmText={cancelSeries ? "Cancel Entire Series" : "Yes, Release Slot"}
            cancelText="Keep Booking"
            danger={true}
            loading={cancellingLoading}
            onConfirm={confirmCancel}
            onCancel={() => {
              setCancellingBooking(null);
              setCancelSeries(false);
            }}
          >
            {cancellingBooking?.series && (
              <label className="flex items-center space-x-2.5 text-xs text-[#111111] bg-[#F5F5F5] p-3 rounded-xl border border-[#E5E5E5] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cancelSeries}
                  onChange={(e) => setCancelSeries(e.target.checked)}
                  className="rounded text-[#F58220] focus:ring-[#F58220] w-4 h-4 cursor-pointer"
                  id="cancel-series-checkbox"
                />
                <div>
                  <span className="font-bold">Cancel entire recurring series</span>
                  <p className="text-[11px] text-[#6B6B6B] font-normal">Also cancel all other scheduled occurrences in Series #{cancellingBooking.series}.</p>
                </div>
              </label>
            )}
          </ConfirmModal>
        </main>
      </div>
    </div>
  );
}
