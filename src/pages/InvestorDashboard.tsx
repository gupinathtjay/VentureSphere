import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bookmark, Briefcase, Compass, MessageSquare } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Conversation, InvestorInterest, Startup } from '../../shared/types.ts';
import { EmptyState, StatusText } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { formatCurrency, formatDateLabel } from '../lib/validation.ts';
import {
  getOrCreateConversation,
  subscribeActiveStartups,
  subscribeInvestorInterests,
  subscribeMyConversations,
  subscribeSavedStartups,
  toggleSaveStartup,
} from '../services/firestoreService.ts';

export function InvestorOverview() {
  const { firebaseUser } = useAuth();
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [interests, setInterests] = useState<InvestorInterest[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [startups, setStartups] = useState<Startup[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubSaved = subscribeSavedStartups(firebaseUser.uid, setSavedIds);
    const unsubInt = subscribeInvestorInterests(firebaseUser.uid, setInterests);
    const unsubConv = subscribeMyConversations(firebaseUser.uid, setConversations);
    const unsubStp = subscribeActiveStartups(setStartups);
    return () => {
      unsubSaved();
      unsubInt();
      unsubConv();
      unsubStp();
    };
  }, [firebaseUser]);

  const stageCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of startups) {
      map[s.businessStage] = (map[s.businessStage] || 0) + 1;
    }
    return Object.entries(map).map(([stage, count]) => ({ stage, count }));
  }, [startups]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Investor Overview</h1>
        <p className="text-sm text-[#94A3B8]">
          Monitor saved ventures, active founder introductions, and deal-flow stage distribution.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Saved Startups</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#6654F1]">{savedIds.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Active Interests</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#10B981]">{interests.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Founder Conversations</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#3478F6]">{conversations.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Active Hub Startups</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#F8FAFC]">{startups.length}</div>
        </div>
      </div>

      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Active Startups by Funding Stage</h2>
          <Link to="/startup-hub" className="text-xs text-[#3478F6] hover:underline">
            Explore Startup Hub
          </Link>
        </div>
        {stageCounts.length === 0 ? (
          <p className="text-sm text-[#94A3B8] py-12 text-center">
            No active startups published yet. Stage distribution will appear here once startups go live.
          </p>
        ) : (
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageCounts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="stage" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#111827', borderColor: '#334155', color: '#F8FAFC' }}
                />
                <Bar dataKey="count" fill="#6654F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

export function InvestorSavedView() {
  const { firebaseUser } = useAuth();
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [startups, setStartups] = useState<Startup[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubSaved = subscribeSavedStartups(firebaseUser.uid, setSavedIds);
    const unsubStp = subscribeActiveStartups(setStartups);
    return () => {
      unsubSaved();
      unsubStp();
    };
  }, [firebaseUser]);

  const savedStartups = startups.filter((s) => savedIds.includes(s.id));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Saved Startups</h1>
        <p className="text-sm text-[#94A3B8]">Shortlisted startup opportunities from the Startup Hub.</p>
      </div>

      {savedStartups.length === 0 ? (
        <EmptyState
          title="No saved startups yet"
          description="Bookmark startups in the Startup Hub to track their funding progress here."
          icon={<Bookmark className="w-5 h-5" />}
          action={
            <Link to="/startup-hub" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium">
              <Compass className="w-4 h-4" />
              <span>Explore Startup Hub</span>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {savedStartups.map((s) => (
            <div key={s.id} className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-[#94A3B8]">
                    {s.industry} · {s.businessStage}
                  </div>
                  <Link to={`/startup-hub/${s.id}`} className="text-lg font-bold text-[#F8FAFC] hover:text-[#3478F6]">
                    {s.name}
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={() => firebaseUser && void toggleSaveStartup(firebaseUser.uid, s, true)}
                  className="text-xs text-[#94A3B8] hover:text-[#EF4444]"
                >
                  Remove
                </button>
              </div>
              <p className="text-sm text-[#94A3B8] line-clamp-2">{s.shortDescription}</p>
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="font-mono-tabular text-[#10B981]">Target: {formatCurrency(s.fundingTarget, s.currency)}</span>
                <Link to={`/startup-hub/${s.id}`} className="text-[#3478F6] font-medium hover:underline">
                  View Pitch
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function InvestorInterestsView() {
  const { firebaseUser, profile } = useAuth();
  const navigate = useNavigate();
  const [interests, setInterests] = useState<InvestorInterest[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeInvestorInterests(firebaseUser.uid, setInterests);
    return () => unsub();
  }, [firebaseUser]);

  const handleMessageFounder = async (item: InvestorInterest) => {
    if (!firebaseUser || !profile) return;
    const convId = await getOrCreateConversation({
      myUid: firebaseUser.uid,
      myName: profile.fullName,
      myRole: profile.role,
      otherUid: item.founderId,
      otherName: item.startupName,
      otherRole: 'entrepreneur',
      contextLabel: `Startup: ${item.startupName}`,
    });
    navigate(`/messages?c=${encodeURIComponent(convId)}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">My Investment Interests</h1>
        <p className="text-sm text-[#94A3B8]">
          Track founder responses and document access grants for your submitted inquiries.
        </p>
      </div>

      {interests.length === 0 ? (
        <EmptyState
          title="No investment interests submitted"
          description="Submit an interest inquiry from any Startup Hub listing to connect with founders."
          icon={<Briefcase className="w-5 h-5" />}
          action={
            <Link to="/startup-hub" className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium">
              Explore Startups
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {interests.map((item) => (
            <div key={item.id} className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-3">
                    <Link to={`/startup-hub/${item.startupId}`} className="text-base font-bold text-[#F8FAFC] hover:text-[#3478F6]">
                      {item.startupName}
                    </Link>
                    <StatusText status={item.status} />
                  </div>
                  <div className="text-xs text-[#94A3B8] mt-1">
                    Ticket: {item.amountRange} · Submitted {formatDateLabel(item.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleMessageFounder(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800 self-start sm:self-auto"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Message Founder</span>
                </button>
              </div>
              <p className="text-sm text-[#94A3B8]">{item.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
