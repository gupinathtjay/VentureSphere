import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bookmark, FileLock2, FileText, Lock, MessageSquare, Send } from 'lucide-react';
import type { PublicProfile, Startup, StartupPrivateDoc } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency, formatDateLabel, sanitizeExternalUrl } from '../lib/validation.ts';
import {
  expressInvestorInterest,
  getOrCreateConversation,
  getPublicProfile,
  getStartupById,
  incrementStartupView,
  listStartupPrivateDocs,
  subscribeSavedStartups,
  toggleSaveStartup,
} from '../services/firestoreService.ts';

export function StartupDetailsPage() {
  const { startupId } = useParams<{ startupId: string }>();
  const navigate = useNavigate();
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();

  const [startup, setStartup] = useState<Startup | null>(null);
  const [founderProfile, setFounderProfile] = useState<PublicProfile | null>(null);
  const [privateDocs, setPrivateDocs] = useState<StartupPrivateDoc[]>([]);
  const [docsAccessible, setDocsAccessible] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [amountRange, setAmountRange] = useState('৳ 15,00,000 – ৳ 50,00,000');
  const [interestMessage, setInterestMessage] = useState('');
  const [sendingInterest, setSendingInterest] = useState(false);

  useEffect(() => {
    if (!startupId) return;
    let active = true;
    setLoading(true);

    getStartupById(startupId)
      .then(async (s) => {
        if (!active) return;
        setStartup(s);
        if (s) {
          const fp = await getPublicProfile(s.founderId);
          if (active) setFounderProfile(fp);

          if (firebaseUser) {
            void incrementStartupView(s);
            if (firebaseUser.emailVerified) {
              try {
                const docs = await listStartupPrivateDocs(s.id);
                if (active) {
                  setPrivateDocs(docs);
                  setDocsAccessible(true);
                }
              } catch {
                if (active) setDocsAccessible(false);
              }
            }
          }
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [firebaseUser, startupId]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeSavedStartups(firebaseUser.uid, setSavedIds);
    return () => unsub();
  }, [firebaseUser]);

  const handleContactFounder = async () => {
    if (!firebaseUser || !profile) {
      showToast('Sign in to contact the founder.', 'info');
      navigate('/login');
      return;
    }
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email address before sending messages.', 'info');
      return;
    }
    if (!startup) return;
    if (startup.founderId === firebaseUser.uid) {
      showToast('You are the founder of this startup.', 'info');
      return;
    }
    const convId = await getOrCreateConversation({
      myUid: firebaseUser.uid,
      myName: profile.fullName,
      myRole: profile.role,
      otherUid: startup.founderId,
      otherName: founderProfile?.fullName || startup.founderName,
      otherRole: founderProfile?.role || 'entrepreneur',
      contextLabel: `Startup: ${startup.name}`,
    });
    navigate(`/messages?c=${encodeURIComponent(convId)}`);
  };

  const handleSubmitInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !startup) {
      showToast('Sign in as an investor to express interest.', 'info');
      navigate('/login');
      return;
    }
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email before submitting an investment inquiry.', 'info');
      return;
    }
    if (profile.role !== 'investor' && profile.role !== 'admin') {
      showToast('Only Investor accounts can submit investment interest inquiries.', 'error');
      return;
    }
    if (interestMessage.trim().length < 5) {
      showToast('Enter a brief note explaining your investment interest.', 'error');
      return;
    }

    setSendingInterest(true);
    try {
      await expressInvestorInterest({
        investorId: firebaseUser.uid,
        investorName: profile.fullName,
        startup,
        amountRange,
        message: interestMessage.trim(),
      });
      setInterestMessage('');
      showToast('Investment interest inquiry sent to founder.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send inquiry.', 'error');
    } finally {
      setSendingInterest(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-96 rounded-xl bg-[#151D2E] border border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!startup) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <EmptyState
          title="Startup profile not found"
          description="This venture listing is unavailable or set to draft."
          action={
            <Link to="/startup-hub" className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium">
              Back to Startup Hub
            </Link>
          }
        />
      </div>
    );
  }

  const isSaved = savedIds.includes(startup.id);
  const pct =
    startup.fundingTarget > 0
      ? Math.min(100, Math.round((startup.fundingRaised / startup.fundingTarget) * 100))
      : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <Link
        to="/startup-hub"
        className="inline-flex items-center gap-2 text-sm text-[#94A3B8] hover:text-[#F8FAFC] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Startup Hub
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Venture Dossier */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-xl overflow-hidden bg-[#151D2E] border border-slate-800">
            <div className="aspect-[16/9] bg-[#111827]">
              <ResilientImage
                src={startup.coverImage}
                alt={startup.name}
                fallbackKind="startup"
                label={startup.name}
              />
            </div>
            <div className="p-6 sm:p-8 space-y-4">
              <div className="text-xs text-[#94A3B8]">
                <span>{startup.industry}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{startup.businessStage}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{startup.fundingStatus}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>Listed {formatDateLabel(startup.createdAt)}</span>
              </div>
              <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">{startup.name}</h1>
              <p className="text-base text-[#94A3B8] leading-relaxed">{startup.shortDescription}</p>
            </div>
          </div>

          <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-[#F8FAFC]">Venture Overview</h2>
              <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed whitespace-pre-line">
                {startup.fullDescription}
              </p>
            </div>
            <div className="pt-5 border-t border-slate-800">
              <h2 className="text-lg font-semibold text-[#F8FAFC]">Business Model</h2>
              <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">{startup.businessModel}</p>
            </div>
            <div className="pt-5 border-t border-slate-800">
              <h2 className="text-lg font-semibold text-[#F8FAFC]">Pitch Summary</h2>
              <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">{startup.pitchSummary}</p>
            </div>
          </div>

          {/* Protected Private Documents */}
          <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileLock2 className="w-4 h-4 text-[#6654F1]" />
                <h2 className="text-base font-semibold text-[#F8FAFC]">Confidential Pitch Documents</h2>
              </div>
              <span className="text-xs text-[#94A3B8]">Permission-Gated</span>
            </div>

            {docsAccessible ? (
              privateDocs.length === 0 ? (
                <p className="text-sm text-[#94A3B8]">
                  No confidential pitch documents have been uploaded by the founder yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {privateDocs.map((d) => {
                    const safeDocUrl = sanitizeExternalUrl(d.url);
                    return (
                      <div
                        key={d.id}
                        className="rounded-lg bg-[#111827] border border-slate-800 p-3.5 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText className="w-4 h-4 text-[#3478F6] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#F8FAFC] truncate">{d.title}</div>
                            <div className="text-xs text-[#94A3B8]">{d.docType}</div>
                          </div>
                        </div>
                        {safeDocUrl && (
                          <a
                            href={safeDocUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800 whitespace-nowrap"
                          >
                            Open File
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="rounded-lg bg-[#111827] border border-slate-800 p-4 flex items-start gap-3 text-sm text-[#94A3B8]">
                <Lock className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                <span>
                  Private pitch decks and financial models are hidden until the founder grants document access to your account. Express investment interest or message the founder to request access.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right Sidebar: Funding, Founder & Investor Interest */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5">
            <div className="space-y-2">
              <div className="text-xs text-[#94A3B8]">Capital Target</div>
              <div className="font-mono-tabular text-2xl font-bold text-[#F8FAFC]">
                {formatCurrency(startup.fundingTarget, startup.currency)}
              </div>
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Committed: {formatCurrency(startup.fundingRaised, startup.currency)}</span>
                <span className="font-mono-tabular text-[#10B981]">{pct}%</span>
              </div>
              <div className="h-2 rounded-full bg-[#111827] overflow-hidden">
                <div className="h-full bg-[#6654F1] rounded-full" style={{ width: `${pct}%` }} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-800 text-center">
              <div>
                <div className="font-mono-tabular text-sm font-bold text-[#F8FAFC]">{startup.viewCount}</div>
                <div className="text-xs text-[#94A3B8]">Views</div>
              </div>
              <div>
                <div className="font-mono-tabular text-sm font-bold text-[#F8FAFC]">{startup.savedCount}</div>
                <div className="text-xs text-[#94A3B8]">Saved</div>
              </div>
              <div>
                <div className="font-mono-tabular text-sm font-bold text-[#F8FAFC]">{startup.interestCount}</div>
                <div className="text-xs text-[#94A3B8]">Interests</div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <div className="text-xs text-[#94A3B8]">Founder</div>
              <div className="text-sm font-semibold text-[#F8FAFC]">
                {founderProfile?.fullName || startup.founderName}
              </div>
              {founderProfile?.headline && (
                <div className="text-xs text-[#94A3B8]">{founderProfile.headline}</div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleContactFounder}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#111827] border border-slate-700 hover:border-slate-500 text-sm font-medium text-[#F8FAFC]"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Contact Founder</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!firebaseUser) {
                      showToast('Sign in to bookmark startups.', 'info');
                      return;
                    }
                    void toggleSaveStartup(firebaseUser.uid, startup, isSaved);
                  }}
                  className={`p-2.5 rounded-lg border transition-colors ${
                    isSaved
                      ? 'bg-[#6654F1]/15 border-[#6654F1] text-[#6654F1]'
                      : 'bg-[#111827] border-slate-700 text-[#94A3B8]'
                  }`}
                  aria-label="Save startup"
                >
                  <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          </div>

          {/* Investor Interest Inquiry Form */}
          <form
            onSubmit={handleSubmitInterest}
            className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Express Investment Interest</h2>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Initiates a non-binding founder introduction. No direct financial transfer occurs on-platform.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#94A3B8]" htmlFor="int-range">
                Indicative Ticket Range
              </label>
              <select
                id="int-range"
                value={amountRange}
                onChange={(e) => setAmountRange(e.target.value)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              >
                <option value="৳ 5,00,000 – ৳ 15,00,000">৳ 5,00,000 – ৳ 15,00,000</option>
                <option value="৳ 15,00,000 – ৳ 50,00,000">৳ 15,00,000 – ৳ 50,00,000</option>
                <option value="৳ 50,00,000 – ৳ 2,00,00,000">৳ 50,00,000 – ৳ 2,00,00,000</option>
                <option value="৳ 2,00,00,000+">৳ 2,00,00,000+</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#94A3B8]" htmlFor="int-msg">
                Introduction Note
              </label>
              <textarea
                id="int-msg"
                rows={3}
                required
                value={interestMessage}
                onChange={(e) => setInterestMessage(e.target.value)}
                placeholder="Share your fund focus, diligence questions, or intro availability..."
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={sendingInterest}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>{sendingInterest ? 'Sending Inquiry...' : 'Submit Interest Inquiry'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
