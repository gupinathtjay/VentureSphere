import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Search } from 'lucide-react';
import type { Startup, StartupStage } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { CardGridSkeleton, EmptyState } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency } from '../lib/validation.ts';
import {
  subscribeActiveStartups,
  subscribeSavedStartups,
  toggleSaveStartup,
} from '../services/firestoreService.ts';

const STAGES: Array<'All' | StartupStage> = ['All', 'Idea', 'MVP', 'Pre-Seed', 'Seed', 'Series A', 'Growth'];

export function StartupHubPage() {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [startups, setStartups] = useState<Startup[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState('All');
  const [selectedStage, setSelectedStage] = useState<'All' | StartupStage>('All');

  useEffect(() => {
    const unsub = subscribeActiveStartups((list) => {
      setStartups(list);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setSavedIds([]);
      return;
    }
    const unsub = subscribeSavedStartups(firebaseUser.uid, setSavedIds);
    return () => unsub();
  }, [firebaseUser]);

  const industries = useMemo(() => {
    const unique = Array.from(new Set(startups.map((s) => s.industry))).sort();
    return ['All', ...unique];
  }, [startups]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return startups.filter((s) => {
      if (selectedIndustry !== 'All' && s.industry !== selectedIndustry) return false;
      if (selectedStage !== 'All' && s.businessStage !== selectedStage) return false;
      if (q) {
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.shortDescription.toLowerCase().includes(q) ||
          s.industry.toLowerCase().includes(q) ||
          s.founderName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [searchTerm, selectedIndustry, selectedStage, startups]);

  const handleToggleSave = async (startup: Startup) => {
    if (!firebaseUser) {
      showToast('Sign in to bookmark startups.', 'info');
      return;
    }
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email to save startups.', 'info');
      return;
    }
    const currentlySaved = savedIds.includes(startup.id);
    const saved = await toggleSaveStartup(firebaseUser.uid, startup, currentlySaved);
    showToast(saved ? `Saved ${startup.name}.` : `Removed ${startup.name} from saved startups.`, 'success');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">Startup Hub</h1>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            Discover high-potential ventures, inspect funding milestones, and connect directly with founders.
          </p>
        </div>
        <div className="text-xs text-[#94A3B8] font-mono-tabular">
          {filtered.length} {filtered.length === 1 ? 'startup' : 'startups'} listed
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search startups, industries, or founders..."
              className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedIndustry}
              onChange={(e) => setSelectedIndustry(e.target.value)}
              aria-label="Filter by industry"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            >
              {industries.map((ind) => (
                <option key={ind} value={ind}>
                  {ind === 'All' ? 'All Industries' : ind}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedStage}
              onChange={(e) => setSelectedStage(e.target.value as 'All' | StartupStage)}
              aria-label="Filter by stage"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            >
              {STAGES.map((st) => (
                <option key={st} value={st}>
                  {st === 'All' ? 'All Funding Stages' : st}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Startup Cards */}
      {loading ? (
        <CardGridSkeleton count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No startups match your criteria"
          description={
            startups.length === 0
              ? 'No startup profiles have been published yet. Entrepreneurs can submit startups from their dashboard.'
              : 'Try broadening your industry or stage filter.'
          }
          action={
            startups.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedIndustry('All');
                  setSelectedStage('All');
                }}
                className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
              >
                Reset Filters
              </button>
            ) : (
              <Link
                to="/register?role=entrepreneur"
                className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
              >
                Launch a Startup Profile
              </Link>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((startup) => {
            const isSaved = savedIds.includes(startup.id);
            const pct =
              startup.fundingTarget > 0
                ? Math.min(100, Math.round((startup.fundingRaised / startup.fundingTarget) * 100))
                : 0;
            return (
              <div
                key={startup.id}
                className="rounded-xl bg-[#151D2E] border border-slate-800/90 overflow-hidden flex flex-col justify-between hover:border-slate-700 transition-colors"
              >
                <div>
                  <Link to={`/startup-hub/${startup.id}`} className="block aspect-[16/9] bg-[#111827] overflow-hidden">
                    <ResilientImage
                      src={startup.coverImage}
                      alt={startup.name}
                      fallbackKind="startup"
                      label={startup.name}
                    />
                  </Link>
                  <div className="p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs text-[#94A3B8] truncate">
                        <span>{startup.industry}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{startup.businessStage}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{startup.fundingStatus}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleSave(startup)}
                        aria-label={isSaved ? 'Remove bookmark' : 'Save startup'}
                        className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                          isSaved
                            ? 'bg-[#6654F1]/15 border-[#6654F1]/40 text-[#6654F1]'
                            : 'bg-[#111827] border-slate-700 text-[#94A3B8] hover:text-[#F8FAFC]'
                        }`}
                      >
                        <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                    <Link
                      to={`/startup-hub/${startup.id}`}
                      className="block text-xl font-bold text-[#F8FAFC] hover:text-[#3478F6] transition-colors"
                    >
                      {startup.name}
                    </Link>

                    <p className="text-sm text-[#94A3B8] line-clamp-2 leading-relaxed">
                      {startup.shortDescription}
                    </p>
                  </div>
                </div>

                <div className="px-6 pb-6 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94A3B8]">
                        Raised <span className="font-mono-tabular text-[#F8FAFC]">{formatCurrency(startup.fundingRaised, startup.currency)}</span>
                      </span>
                      <span className="font-mono-tabular text-[#10B981]">
                        Target {formatCurrency(startup.fundingTarget, startup.currency)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#111827] overflow-hidden">
                      <div
                        className="h-full bg-[#6654F1] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-[#94A3B8]">
                    <span>Founder: {startup.founderName}</span>
                    <Link
                      to={`/startup-hub/${startup.id}`}
                      className="text-[#3478F6] font-medium hover:underline"
                    >
                      Explore Pitch
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
