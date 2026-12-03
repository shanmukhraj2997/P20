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
import Link from 'next/link';

export default function PermissionSlipVerificationPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [slips, setSlips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Action Modals State
  const [verifySlipModal, setVerifySlipModal] = useState(null);
  const [verifyNotes, setVerifyNotes] = useState('');
  const [rejectSlipModal, setRejectSlipModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [allocateSlipModal, setAllocateSlipModal] = useState(null);
  const [conflictsData, setConflictsData] = useState(null);
  const [conflictsLoading, setConflictsLoading] = useState(false);
  const [overrideConflicting, setOverrideConflicting] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [modalError, setModalError] = useState(null);

  const isAuthorized = user && (['dept_head', 'facility_mgr', 'admin'].includes(user.role) || user.is_superuser);
  const canOverrideRole = user && (['facility_mgr', 'admin'].includes(user.role) || user.is_superuser);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  const fetchSlips = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const data = await api.permissionSlips.list(params);
      setSlips(data);
    } catch (err) {
      setError(err.message || 'Failed to fetch slips for verification.');
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, statusFilter, searchQuery]);

  useEffect(() => {
    if (isAuthorized) {
      fetchSlips();
    }
  }, [isAuthorized, fetchSlips]);

  // Mark Under Review
  const handleMarkUnderReview = async (slip) => {
    setActionSubmitting(true);
    setFeedback(null);
    try {
      await api.permissionSlips.review(slip.id);
      setFeedback({
        type: 'success',
        message: `Permission Slip [${slip.reference_number}] moved to Under Review.`
      });
      fetchSlips();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Action failed.' });
    } finally {
      setActionSubmitting(false);
    }
  };

  // Confirm Verification
  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    if (!verifySlipModal) return;
    setActionSubmitting(true);
    setModalError(null);
    setFeedback(null);
    try {
      await api.permissionSlips.verify(verifySlipModal.id, verifyNotes.trim());
      setFeedback({
        type: 'success',
        message: `Permission Slip [${verifySlipModal.reference_number}] officially verified and approved for room allocation.`
      });
      setVerifySlipModal(null);
      setVerifyNotes('');
      fetchSlips();
    } catch (err) {
      setModalError(err.message || 'Verification failed.');
    } finally {
      setActionSubmitting(false);
    }
  };

  // Confirm Rejection
  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectSlipModal) return;
    if (rejectReason.trim().length < 5) {
      setModalError('Rejection reason must be at least 5 characters long.');
      return;
    }
    setActionSubmitting(true);
    setModalError(null);
    setFeedback(null);
    try {
      await api.permissionSlips.reject(rejectSlipModal.id, rejectReason.trim());
      setFeedback({
        type: 'success',
        message: `Permission Slip [${rejectSlipModal.reference_number}] rejected.`
      });
      setRejectSlipModal(null);
      setRejectReason('');
      fetchSlips();
    } catch (err) {
      setModalError(err.message || 'Rejection failed.');
    } finally {
      setActionSubmitting(false);
    }
  };

  // Open Allocate Modal and Check Conflicts
  const openAllocateModal = async (slip) => {
    setAllocateSlipModal(slip);
    setConflictsLoading(true);
    setConflictsData(null);
    setModalError(null);
    setOverrideConflicting(false);
    setOverrideReason('');
    try {
      const data = await api.permissionSlips.conflicts(slip.id);
      setConflictsData(data);
    } catch (err) {
      setModalError(err.message || 'Failed to inspect resource conflicts.');
    } finally {
      setConflictsLoading(false);
    }
  };

  // Execute Room Allocation
  const handleAllocateSubmit = async (e) => {
    e.preventDefault();
    if (!allocateSlipModal) return;

    if (conflictsData?.has_conflicts && !overrideConflicting) {
      setModalError('Room has active booking conflicts. Check "Authorize Conflict Override" to displace them.');
      return;
    }

    if (overrideConflicting && !overrideReason.trim()) {
      setModalError('An administrative override justification reason is mandatory.');
      return;
    }

    setActionSubmitting(true);
    setModalError(null);
    setFeedback(null);
    try {
      const resp = await api.permissionSlips.allocate(allocateSlipModal.id, {
        override: overrideConflicting,
        override_reason: overrideReason.trim(),
      });
      setFeedback({
        type: 'success',
        message:
          `Room ${allocateSlipModal.resource_name} officially allocated! Booking #${resp.booking_id} created.`
          + (resp.partially_reassigned_count ? ` (${resp.partially_reassigned_count} booking partially reassigned; non-overlapping time retained.)` : '')
          + (resp.displaced_bookings_count ? ` (${resp.displaced_bookings_count} fully overlapping booking displaced.)` : ''),
      });
      setAllocateSlipModal(null);
      fetchSlips();
    } catch (err) {
      setModalError(err.message || 'Room allocation failed.');
    } finally {
      setActionSubmitting(false);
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
                Official permission slip verification is restricted to Department Heads, Facility Managers, and Administrators.
              </p>
            </div>
          </main>
        </div>
      </div>
    );
  }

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
                  University Permission Verification & Allocation
                </h1>
                <span className="text-xs bg-purple-500/25 text-purple-200 border border-purple-400/40 px-2.5 py-0.5 rounded-full font-medium">
                  Administrative Workflow
                </span>
              </div>
              <p className="text-xs md:text-sm text-white/70 mt-1">
                Audit submitted paper permission slips, verify official credentials, and execute conflict-safe room allocations.
              </p>
            </div>

            <Link
              href="/permission-slips"
              className="bg-white/15 hover:bg-white/25 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition"
            >
              ← Back to Slips
            </Link>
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
              <button onClick={() => setFeedback(null)} className="text-xs underline ml-4 hover:opacity-80 cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {/* Filters Bar */}
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 glass-panel p-4 rounded-2xl">
            <div className="flex items-center gap-1 bg-white/60 p-1 rounded-xl border border-black/5 overflow-x-auto w-full md:w-auto">
              {[
                { id: 'all', label: 'All Slips' },
                { id: 'submitted', label: 'Submitted (New)' },
                { id: 'under_review', label: 'Under Review' },
                { id: 'verified', label: 'Verified & Ready' },
                { id: 'allocated', label: 'Allocated' },
                { id: 'rejected', label: 'Rejected' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`text-xs px-3.5 py-1.5 rounded-lg font-semibold transition whitespace-nowrap cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-purple-600 text-white shadow'
                      : 'text-[#6B6B6B] hover:text-[#111111] hover:bg-white/70'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <input
                type="text"
                placeholder="Search ref #, requester, purpose..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/80 border border-white/95 text-[#111111] placeholder-[#6B6B6B] text-xs rounded-xl pl-3 pr-8 py-2.5 focus:outline-none focus:bg-white focus:ring-2 focus:ring-purple-500 shadow-2xs"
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

          {/* Slips Verification Table */}
          {loading ? (
            <div className="glass-panel rounded-3xl p-12 text-center text-[#6B6B6B] text-xs">Loading verification requests...</div>
          ) : error ? (
            <div className="p-6 bg-rose-50/90 border border-rose-300 rounded-2xl text-rose-800 text-sm">
              {error}
            </div>
          ) : slips.length === 0 ? (
            <EmptyState
              title="No Pending Slips"
              description="No permission slips match your selected filter criteria."
            />
          ) : (
            <div className="glass-panel rounded-3xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#4B5563]">
                  <thead className="bg-white/60 text-[#111111] uppercase font-bold text-[11px] border-b border-black/5">
                    <tr>
                      <th className="px-4 py-3.5">Ref # & Document</th>
                      <th className="px-4 py-3.5">Requester & Dept</th>
                      <th className="px-4 py-3.5">Target Facility</th>
                      <th className="px-4 py-3.5">Time Window</th>
                      <th className="px-4 py-3.5">Signing Official</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5 text-right">Verification Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 font-normal">
                    {slips.map((slip) => {
                      const isSubmitted = slip.verification_status === 'submitted';
                      const isUnderReview = slip.verification_status === 'under_review';
                      const isVerified = slip.verification_status === 'verified';
                      const isAllocated = slip.verification_status === 'allocated';

                      return (
                        <tr key={slip.id} className="hover:bg-white/60 transition">
                          <td className="px-4 py-3.5 font-mono font-semibold text-[#111111]">
                            <div>{slip.reference_number}</div>
                            {slip.document_url && (
                              <a
                                href={slip.document_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-block mt-1 text-[11px] text-[#F58220] hover:underline"
                              >
                                📄 View Uploaded Slip
                              </a>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-[#111111]">{slip.requester_name}</div>
                            <div className="text-[11px] text-[#6B6B6B]">{slip.department}</div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-[#111111]">{slip.resource_name}</div>
                            <div className="text-[11px] text-[#6B6B6B]">{slip.resource_location}</div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="text-[#111111] font-medium">
                              {new Date(slip.start_datetime).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                            </div>
                            <div className="text-[11px] text-[#6B6B6B]">
                              {new Date(slip.start_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – {new Date(slip.end_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="text-[#111111] font-medium">{slip.issuing_authority_name}</div>
                            <div className="text-[11px] text-[#6B6B6B]">{slip.issuing_authority_designation}</div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="text-[10px] px-2.5 py-0.5 rounded-full border font-semibold bg-white/80 border-black/10 text-[#111111]">
                              {slip.status_display}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right space-x-2">
                            {isSubmitted && (
                              <button
                                onClick={() => handleMarkUnderReview(slip)}
                                disabled={actionSubmitting}
                                className="bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                              >
                                Review
                              </button>
                            )}

                            {(isSubmitted || isUnderReview) && (
                              <>
                                <button
                                  onClick={() => {
                                    setVerifySlipModal(slip);
                                    setVerifyNotes('');
                                    setModalError(null);
                                  }}
                                  disabled={actionSubmitting}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                                >
                                  Verify & Approve
                                </button>
                                <button
                                  onClick={() => {
                                    setRejectSlipModal(slip);
                                    setRejectReason('');
                                    setModalError(null);
                                  }}
                                  disabled={actionSubmitting}
                                  className="bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}

                            {isVerified && (
                              <button
                                onClick={() => openAllocateModal(slip)}
                                disabled={actionSubmitting}
                                className="bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg transition shadow cursor-pointer"
                              >
                                Allocate Room
                              </button>
                            )}

                            {isAllocated && (
                              <span className="text-emerald-700 font-mono text-[11px] font-semibold">
                                ✓ Room Allocated (#{slip.linked_booking})
                              </span>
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

          {/* Verification Modal */}
          {verifySlipModal && (
            <div className="fixed inset-0 z-50 bg-[#111111]/60 backdrop-blur-md flex items-center justify-center p-4">
              <div className="bg-white/92 backdrop-blur-2xl border border-white/95 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
                <h3 className="text-base font-bold text-[#111111]">
                  Verify Permission Slip [{verifySlipModal.reference_number}]
                </h3>
                <p className="text-xs text-[#6B6B6B]">
                  By verifying this slip, you certify that the signing authority credentials and physical seal have been authenticated.
                </p>

                <form onSubmit={handleVerifySubmit} className="space-y-4">
                  {modalError && (
                    <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-800">
                      {modalError}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1">
                      Verification Notes (Optional)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="e.g. Verified with Registrar office registry log."
                      value={verifyNotes}
                      onChange={(e) => setVerifyNotes(e.target.value)}
                      className="w-full bg-[#F5F5F5] border border-[#E5E5E5] rounded-xl p-3 text-xs text-[#111111] focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setVerifySlipModal(null)}
                      className="px-4 py-2 bg-white hover:bg-[#F5F5F5] text-[#111111] border border-black/15 text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionSubmitting}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {actionSubmitting ? 'Verifying...' : 'Certify & Verify'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Rejection Modal */}
          {rejectSlipModal && (
            <div className="fixed inset-0 z-50 bg-[#111111]/60 backdrop-blur-md flex items-center justify-center p-4">
              <div className="bg-white/92 backdrop-blur-2xl border border-white/95 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
                <h3 className="text-base font-bold text-rose-700">
                  Reject Permission Slip [{rejectSlipModal.reference_number}]
                </h3>
                <p className="text-xs text-[#6B6B6B]">
                  Please provide a clear administrative reason for rejecting this official request.
                </p>

                <form onSubmit={handleRejectSubmit} className="space-y-4">
                  {modalError && (
                    <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-800">
                      {modalError}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1">
                      Mandatory Rejection Reason *
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="e.g. Signature does not match registrar records or unapproved event type."
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      className="w-full bg-[#F5F5F5] border border-[#E5E5E5] rounded-xl p-3 text-xs text-[#111111] focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setRejectSlipModal(null)}
                      className="px-4 py-2 bg-white hover:bg-[#F5F5F5] text-[#111111] border border-black/15 text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionSubmitting}
                      className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {actionSubmitting ? 'Rejecting...' : 'Reject Request'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Room Allocation & Conflict Override Modal */}
          {allocateSlipModal && (
            <div className="fixed inset-0 z-50 bg-[#111111]/60 backdrop-blur-md flex items-center justify-center p-4">
              <div className="bg-white/92 backdrop-blur-2xl border border-white/95 rounded-3xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
                <div className="flex items-center justify-between border-b border-black/5 pb-4">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-purple-700 tracking-wider font-semibold">
                      Official University Room Allocation
                    </span>
                    <h3 className="text-lg font-bold text-[#111111] mt-0.5">
                      Allocate {allocateSlipModal.resource_name}
                    </h3>
                  </div>
                  <button
                    onClick={() => setAllocateSlipModal(null)}
                    aria-label="Close modal"
                    className="text-[#6B6B6B] hover:text-[#111111] text-lg font-mono cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {modalError && (
                  <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-800">
                    {modalError}
                  </div>
                )}

                <div className="text-xs glass-panel-soft p-3.5 rounded-2xl space-y-1">
                  <div><span className="text-[#6B6B6B]">Slip Ref:</span> <span className="font-semibold text-[#111111]">{allocateSlipModal.reference_number}</span></div>
                  <div><span className="text-[#6B6B6B]">Teacher:</span> <span className="text-[#111111]">{allocateSlipModal.requester_name}</span></div>
                  <div><span className="text-[#6B6B6B]">Time Window:</span> <span className="text-[#111111] font-mono">{new Date(allocateSlipModal.start_datetime).toLocaleString()} – {new Date(allocateSlipModal.end_datetime).toLocaleTimeString()}</span></div>
                </div>

                {conflictsLoading ? (
                  <div className="p-8 text-center text-xs text-[#6B6B6B]">Checking PostgreSQL schedule conflicts...</div>
                ) : conflictsData?.has_conflicts ? (
                  <div className="space-y-4">
                    <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl space-y-2">
                      <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                        <span>⚠️ Existing Bookings Conflict Detected ({conflictsData.total_conflicts})</span>
                      </div>
                      <p className="text-[11px] text-amber-800">
                        The requested time slot overlaps with website bookings. An administrative override is required to displace them.
                      </p>
                    </div>

                    {/* Conflict List */}
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {conflictsData.website_conflicts?.map((cb) => (
                        <div key={cb.booking_id} className="text-xs glass-panel-soft p-3 rounded-xl flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-[#111111]">Booking #{cb.booking_id}: {cb.title}</div>
                            <div className="text-[11px] text-[#6B6B6B]">By: {cb.requester.name} ({cb.requester.role})</div>
                            <div className="text-[11px] text-[#6B6B6B] font-mono mt-0.5">
                              {new Date(cb.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – {new Date(cb.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </div>
                          <span className="text-[10px] bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded font-mono">
                            Website Booking
                          </span>
                        </div>
                      ))}
                    </div>

                    {canOverrideRole ? (
                      <div className="space-y-3 pt-2 border-t border-black/5">
                        <label className="flex items-center gap-2 text-xs font-semibold text-purple-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={overrideConflicting}
                            onChange={(e) => setOverrideConflicting(e.target.checked)}
                            className="rounded border-black/20 text-purple-600 focus:ring-purple-500"
                          />
                          <span>Authorize Conflict Override & Displace Website Bookings</span>
                        </label>

                        {overrideConflicting && (
                          <div>
                            <label className="block text-xs font-semibold text-[#111111] mb-1">
                              Mandatory Displacement Justification *
                            </label>
                            <textarea
                              required
                              rows={2}
                              placeholder="e.g. Sanctioned by Registrar for University Academic Accreditation Inspection."
                              value={overrideReason}
                              onChange={(e) => setOverrideReason(e.target.value)}
                              className="w-full bg-[#F5F5F5] border border-[#E5E5E5] rounded-xl p-2.5 text-xs text-[#111111] focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                            />
                            <p className="text-[10px] text-[#6B6B6B] mt-1">
                              On partial overlaps, original holders retain their un-overlapped hours and receive a reassignment notification; full overlaps cancel and restore consumables atomically.
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                        Only Facility Managers and Administrators have authority to override conflicting bookings.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-800 font-medium">
                    ✓ Slot is free on PostgreSQL! No active schedule conflicts detected for this time window.
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-black/5">
                  <button
                    type="button"
                    onClick={() => setAllocateSlipModal(null)}
                    className="px-4 py-2 bg-white hover:bg-[#F5F5F5] text-[#111111] border border-black/15 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAllocateSubmit}
                    disabled={actionSubmitting || (conflictsData?.has_conflicts && !overrideConflicting) || (conflictsData?.has_conflicts && !canOverrideRole)}
                    className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition shadow cursor-pointer"
                  >
                    {actionSubmitting ? 'Allocating...' : 'Confirm Room Allocation'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
