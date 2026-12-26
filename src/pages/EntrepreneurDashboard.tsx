import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Edit2,
  ExternalLink,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  FundingStatus,
  InvestorInterest,
  PublicProfile,
  Startup,
  StartupPrivateDoc,
  StartupStage,
  StartupStatus,
} from '../../shared/types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState, StatusText } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  formatCurrency,
  formatDateLabel,
  normalizeToPoisha,
  poishaToTaka,
  sanitizeExternalUrl,
  startupFormSchema,
  takaToPoisha,
} from '../lib/validation.ts';
import {
  addStartupPrivateDoc,
  createStartup,
  deleteStartup,
  deleteStartupPrivateDoc,
  getOrCreateConversation,
  listStartupPrivateDocs,
  subscribeFounderInterests,
  subscribeFounderStartups,
  subscribePublicProfiles,
  updateInterestStatus,
  updateStartup,
} from '../services/firestoreService.ts';

const STARTUP_COVERS = [
  { label: 'CleanTech & Sustainability', url: '/src/assets/images/startup_cleantech_showcase_1795940890617.jpg' },
  { label: 'Connected Venture Network', url: '/src/assets/images/hero_ecosystem_network_1795940888847.jpg' },
  { label: 'Enterprise Hardware Lab', url: '/src/assets/images/product_hardware_node_1795940888887.jpg' },
];

const INDUSTRIES = [
  'CleanTech',
  'FinTech',
  'Enterprise SaaS',
  'Artificial Intelligence',
  'HealthTech',
  'Supply Chain & Logistics',
  'E-Commerce Infrastructure',
  'EdTech',
];

const STAGES: StartupStage[] = ['Idea', 'MVP', 'Pre-Seed', 'Seed', 'Series A', 'Growth'];
const FUNDING_STATUSES: FundingStatus[] = ['Bootstrapped', 'Raising', 'Committed', 'Closed'];

export function EntrepreneurOverview() {
  const { firebaseUser } = useAuth();
  const [startups, setStartups] = useState<Startup[]>([]);
  const [interests, setInterests] = useState<InvestorInterest[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubS = subscribeFounderStartups(firebaseUser.uid, setStartups);
    const unsubI = subscribeFounderInterests(firebaseUser.uid, setInterests);
    return () => {
      unsubS();
      unsubI();
    };
  }, [firebaseUser]);

  const totalViews = startups.reduce((sum, s) => sum + Number(s.viewCount || 0), 0);
  const totalSaves = startups.reduce((sum, s) => sum + Number(s.savedCount || 0), 0);
  const activeStartups = startups.filter((s) => s.status === 'active').length;

  const chartData = useMemo(() => {
    return startups.slice(0, 8).map((s) => ({
      name: s.name.length > 14 ? `${s.name.slice(0, 14)}…` : s.name,
      views: Number(s.viewCount || 0),
      saves: Number(s.savedCount || 0),
      interests: Number(s.interestCount || 0),
    }));
  }, [startups]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Founder Overview</h1>
          <p className="text-sm text-[#94A3B8]">
            Track startup discovery visibility, investor saves, and active funding inquiries.
          </p>
        </div>
        <Link
          to="/dashboard/entrepreneur/startups"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          Manage Startups
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Published Startups</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#F8FAFC]">
            {activeStartups} <span className="text-xs text-[#94A3B8] font-normal">/ {startups.length}</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Total Profile Views</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#3478F6]">{totalViews}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Investor Bookmarks</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#6654F1]">{totalSaves}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Investor Interests</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#10B981]">{interests.length}</div>
        </div>
      </div>

      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#F8FAFC]">Startup Engagement Breakdown</h2>
        {chartData.length === 0 ? (
          <p className="text-sm text-[#94A3B8] py-12 text-center">
            Create your first startup profile to track profile views, investor bookmarks, and inquiry velocity.
          </p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={{ backgroundColor: '#111827', borderColor: '#334155', color: '#F8FAFC' }} />
                <Bar dataKey="views" name="Views" fill="#3478F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="saves" name="Bookmarks" fill="#6654F1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="interests" name="Interests" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Recent Investor Inquiries</h2>
          <Link to="/dashboard/entrepreneur/interests" className="text-xs text-[#3478F6] hover:underline">
            View All Inquiries
          </Link>
        </div>
        {interests.length === 0 ? (
          <p className="text-sm text-[#94A3B8] py-6 text-center">
            No investor interest inquiries received yet.
          </p>
        ) : (
          <div className="space-y-3">
            {interests.slice(0, 4).map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-[#111827] border border-slate-800/80 p-4"
              >
                <div>
                  <div className="text-sm font-semibold text-[#F8FAFC]">{item.investorName}</div>
                  <div className="text-xs text-[#94A3B8] mt-0.5">
                    {item.startupName} · Target allocation: {item.amountRange}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={item.status} />
                  <span className="text-xs text-[#94A3B8]">{formatDateLabel(item.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function EntrepreneurStartupsView() {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const [startups, setStartups] = useState<Startup[]>([]);
  const [editing, setEditing] = useState<Startup | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Startup | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [industry, setIndustry] = useState('Enterprise SaaS');
  const [businessStage, setBusinessStage] = useState<StartupStage>('MVP');
  const [fundingTarget, setFundingTarget] = useState('2500000');
  const [fundingRaised, setFundingRaised] = useState('0');
  const [fundingStatus, setFundingStatus] = useState<FundingStatus>('Raising');
  const [businessModel, setBusinessModel] = useState('');
  const [pitchSummary, setPitchSummary] = useState('');
  const [coverImage, setCoverImage] = useState(STARTUP_COVERS[0].url);
  const [status, setStatus] = useState<'active' | 'draft'>('active');

  useEffect(() => {
    if (!firebaseUser) return;
    return subscribeFounderStartups(firebaseUser.uid, setStartups);
  }, [firebaseUser]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setShortDescription('');
    setFullDescription('');
    setIndustry('Enterprise SaaS');
    setBusinessStage('MVP');
    setFundingTarget('2500000');
    setFundingRaised('0');
    setFundingStatus('Raising');
    setBusinessModel('');
    setPitchSummary('');
    setCoverImage(STARTUP_COVERS[0].url);
    setStatus('active');
    setShowForm(true);
  };

  const openEdit = (item: Startup) => {
    setEditing(item);
    setName(item.name);
    setShortDescription(item.shortDescription);
    setFullDescription(item.fullDescription);
    setIndustry(item.industry);
    setBusinessStage(item.businessStage);
    setFundingTarget(String(poishaToTaka(normalizeToPoisha(item.fundingTarget, item.currency))));
    setFundingRaised(String(poishaToTaka(normalizeToPoisha(item.fundingRaised, item.currency))));
    setFundingStatus(item.fundingStatus);
    setBusinessModel(item.businessModel);
    setPitchSummary(item.pitchSummary);
    setCoverImage(item.coverImage || STARTUP_COVERS[0].url);
    setStatus(item.status === 'draft' ? 'draft' : 'active');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;

    const parsed = startupFormSchema.safeParse({
      name,
      shortDescription,
      fullDescription,
      industry,
      businessStage,
      fundingTarget: Number(fundingTarget),
      fundingRaised: Number(fundingRaised),
      fundingStatus,
      businessModel,
      pitchSummary,
      coverImage,
      status,
    });

    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'Check startup form fields.', 'error');
      return;
    }

    const safeCover = sanitizeExternalUrl(parsed.data.coverImage) || STARTUP_COVERS[0].url;
    setSaving(true);
    try {
      if (editing) {
        await updateStartup(editing.id, {
          name: parsed.data.name,
          shortDescription: parsed.data.shortDescription,
          fullDescription: parsed.data.fullDescription,
          industry: parsed.data.industry,
          businessStage: parsed.data.businessStage,
          fundingTarget: takaToPoisha(parsed.data.fundingTarget),
          fundingRaised: takaToPoisha(parsed.data.fundingRaised),
          fundingStatus: parsed.data.fundingStatus,
          businessModel: parsed.data.businessModel,
          pitchSummary: parsed.data.pitchSummary,
          coverImage: safeCover,
          status: editing.status === 'suspended' ? 'suspended' : (parsed.data.status as StartupStatus),
        });
        showToast('Startup profile updated.', 'success');
      } else {
        await createStartup({
          founderId: firebaseUser.uid,
          founderName: profile.fullName,
          name: parsed.data.name,
          shortDescription: parsed.data.shortDescription,
          fullDescription: parsed.data.fullDescription,
          industry: parsed.data.industry,
          businessStage: parsed.data.businessStage,
          fundingTarget: takaToPoisha(parsed.data.fundingTarget),
          fundingRaised: takaToPoisha(parsed.data.fundingRaised),
          fundingStatus: parsed.data.fundingStatus,
          businessModel: parsed.data.businessModel,
          pitchSummary: parsed.data.pitchSummary,
          coverImage: safeCover,
          status: parsed.data.status,
        });
        showToast('Startup profile published to VentureSphere.', 'success');
      }
      setShowForm(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save startup.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteStartup(deleteTarget.id);
      showToast('Startup deleted.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete startup.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">My Startups</h1>
          <p className="text-sm text-[#94A3B8]">
            Create and manage startup ventures visible in the VentureSphere Startup Hub.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          Launch Startup Profile
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              {editing ? `Edit ${editing.name}` : 'New Startup Profile'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Startup Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. AetherGrid CleanTech"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Industry</label>
              <select
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#94A3B8]">Short One-Line Summary</label>
            <input
              type="text"
              required
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Concise description shown on Startup Hub cards"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#94A3B8]">Full Venture Overview</label>
            <textarea
              rows={4}
              required
              value={fullDescription}
              onChange={(e) => setFullDescription(e.target.value)}
              placeholder="Describe the problem, product solution, market traction, and team."
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Business Stage</label>
              <select
                value={businessStage}
                onChange={(e) => setBusinessStage(e.target.value as StartupStage)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2.5 text-sm text-[#F8FAFC]"
              >
                {STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Funding Status</label>
              <select
                value={fundingStatus}
                onChange={(e) => setFundingStatus(e.target.value as FundingStatus)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2.5 text-sm text-[#F8FAFC]"
              >
                {FUNDING_STATUSES.map((fs) => (
                  <option key={fs} value={fs}>
                    {fs}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Funding Target (BDT ৳)</label>
              <input
                type="number"
                min="0"
                required
                value={fundingTarget}
                onChange={(e) => setFundingTarget(e.target.value)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-[#F8FAFC]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Capital Raised (BDT ৳)</label>
              <input
                type="number"
                min="0"
                required
                value={fundingRaised}
                onChange={(e) => setFundingRaised(e.target.value)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Business Model</label>
              <textarea
                rows={3}
                required
                value={businessModel}
                onChange={(e) => setBusinessModel(e.target.value)}
                placeholder="Revenue streams, pricing structure, and unit economics"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Pitch Summary</label>
              <textarea
                rows={3}
                required
                value={pitchSummary}
                onChange={(e) => setPitchSummary(e.target.value)}
                placeholder="Key traction milestones and how capital will be deployed"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Cover Image URL or Preset</label>
              <input
                type="text"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                placeholder="https://... or choose preset below"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC]"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                {STARTUP_COVERS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setCoverImage(preset.url)}
                    className={`text-xs px-2.5 py-1 rounded border ${
                      coverImage === preset.url
                        ? 'border-[#6654F1] bg-[#6654F1]/15 text-[#F8FAFC]'
                        : 'border-slate-700 text-[#94A3B8]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Visibility Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'draft')}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC]"
              >
                <option value="active">Active (Visible in Startup Hub)</option>
                <option value="draft">Draft (Private to Founder)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Publish Startup'}
            </button>
          </div>
        </form>
      )}

      {startups.length === 0 ? (
        <EmptyState
          title="No startups created yet"
          description="Launch your startup profile to showcase your venture to verified investors and collaborators."
          icon={<Building2 className="w-5 h-5" />}
          action={
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
            >
              Create First Startup
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {startups.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/9] bg-[#111827] overflow-hidden">
                <ResilientImage
                  src={item.coverImage}
                  alt={item.name}
                  className="w-full h-full object-cover"
                  fallbackKind="startup"
                  label={item.industry}
                />
              </div>
              <div className="p-5 flex-1 flex flex-col space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#3478F6] font-medium">
                      {item.industry} · {item.businessStage}
                    </div>
                    <h3 className="text-lg font-semibold text-[#F8FAFC] mt-0.5">{item.name}</h3>
                  </div>
                  <StatusText status={item.status} />
                </div>
                <p className="text-sm text-[#94A3B8] line-clamp-2 flex-1">{item.shortDescription}</p>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 text-xs">
                  <div>
                    <div className="text-[#94A3B8]">Target</div>
                    <div className="font-mono-tabular text-[#F8FAFC] font-medium">
                      {formatCurrency(item.fundingTarget, item.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#94A3B8]">Views</div>
                    <div className="font-mono-tabular text-[#F8FAFC] font-medium">{item.viewCount}</div>
                  </div>
                  <div>
                    <div className="text-[#94A3B8]">Interests</div>
                    <div className="font-mono-tabular text-[#10B981] font-medium">{item.interestCount}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
                  <Link
                    to={`/startup-hub/${item.id}`}
                    className="text-xs font-medium text-[#3478F6] hover:underline"
                  >
                    View Public Page
                  </Link>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-[#F8FAFC] hover:bg-slate-800"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs text-[#EF4444] hover:bg-[#EF4444]/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Startup Profile"
        description={`Remove "${deleteTarget?.name || ''}" permanently from VentureSphere?`}
        confirmLabel="Delete Startup"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

export function EntrepreneurDocumentsView() {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [startups, setStartups] = useState<Startup[]>([]);
  const [selectedStartupId, setSelectedStartupId] = useState('');
  const [docs, setDocs] = useState<StartupPrivateDoc[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<StartupPrivateDoc['docType']>('Pitch Deck');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    return subscribeFounderStartups(firebaseUser.uid, (list) => {
      setStartups(list);
      if (list.length > 0 && !selectedStartupId) {
        setSelectedStartupId(list[0].id);
      }
    });
  }, [firebaseUser, selectedStartupId]);

  const loadDocs = useCallback(async (startupId: string) => {
    if (!startupId) return;
    setLoadingDocs(true);
    try {
      const items = await listStartupPrivateDocs(startupId);
      setDocs(items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load private documents.', 'error');
    } finally {
      setLoadingDocs(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (selectedStartupId) {
      void loadDocs(selectedStartupId);
    }
  }, [loadDocs, selectedStartupId]);

  const handleAddDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedStartupId) return;
    const safeUrl = sanitizeExternalUrl(url);
    if (!safeUrl) {
      showToast('Enter a valid https:// or http:// document link.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await addStartupPrivateDoc({
        startupId: selectedStartupId,
        founderId: firebaseUser.uid,
        title: title.trim(),
        docType,
        url: safeUrl,
        notes: notes.trim(),
      });
      setTitle('');
      setUrl('');
      setNotes('');
      await loadDocs(selectedStartupId);
      showToast('Private document added to data room.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save document.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (docId: string) => {
    if (!selectedStartupId) return;
    try {
      await deleteStartupPrivateDoc(selectedStartupId, docId);
      await loadDocs(selectedStartupId);
      showToast('Document removed.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete document.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Confidential Pitch Documents</h1>
        <p className="text-sm text-[#94A3B8]">
          Private data-room links are hidden from public visitors and automatically unlocked only for investors whose inquiry you accept.
        </p>
      </div>

      {startups.length === 0 ? (
        <EmptyState
          title="No startups available"
          description="Create a startup profile first before attaching private pitch decks or financial models."
          icon={<Lock className="w-5 h-5" />}
          action={
            <Link
              to="/dashboard/entrepreneur/startups"
              className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
            >
              Create Startup
            </Link>
          }
        />
      ) : (
        <>
          <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <label className="text-sm font-medium text-[#F8FAFC]">Select Startup Data Room</label>
            <select
              value={selectedStartupId}
              onChange={(e) => setSelectedStartupId(e.target.value)}
              className="rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] sm:w-72"
            >
              {startups.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <form
            onSubmit={handleAddDoc}
            className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-[#F8FAFC]">Add Data-Room Document</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Document title (e.g. Q4 Seed Pitch Deck)"
                className="rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC]"
              />
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as StartupPrivateDoc['docType'])}
                className="rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC]"
              >
                <option value="Pitch Deck">Pitch Deck</option>
                <option value="Financial Model">Financial Model</option>
                <option value="Cap Table">Cap Table</option>
                <option value="Due Diligence">Due Diligence</option>
              </select>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC]"
              />
            </div>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional access notes for approved investors"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {submitting ? 'Saving...' : 'Add Document'}
              </button>
            </div>
          </form>

          {loadingDocs ? (
            <div className="text-sm text-[#94A3B8]">Loading confidential documents...</div>
          ) : docs.length === 0 ? (
            <EmptyState
              title="Data room is empty"
              description="Add a pitch deck or financial model above. Only you and approved investors can view these links."
              icon={<FileText className="w-5 h-5" />}
            />
          ) : (
            <div className="space-y-3">
              {docs.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl bg-[#151D2E] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[#3478F6]">{d.docType}</span>
                      <span className="text-sm font-semibold text-[#F8FAFC]">{d.title}</span>
                    </div>
                    {d.notes && <p className="text-xs text-[#94A3B8]">{d.notes}</p>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {sanitizeExternalUrl(d.url) ? (
                      <a
                        href={sanitizeExternalUrl(d.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-[#F8FAFC] hover:bg-slate-800"
                      >
                        Open Link
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Invalid link</span>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(d.id)}
                      className="p-2 rounded-lg text-[#EF4444] hover:bg-[#EF4444]/10"
                      aria-label="Delete document"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function EntrepreneurInterestsView() {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [interests, setInterests] = useState<InvestorInterest[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    return subscribeFounderInterests(firebaseUser.uid, setInterests);
  }, [firebaseUser]);

  const handleStatusChange = async (interest: InvestorInterest, nextStatus: InvestorInterest['status']) => {
    if (!firebaseUser) return;
    try {
      await updateInterestStatus(interest, firebaseUser.uid, nextStatus);
      showToast(
        nextStatus === 'accepted'
          ? 'Inquiry accepted and private data-room access granted to investor.'
          : `Inquiry marked as ${nextStatus}.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update inquiry status.', 'error');
    }
  };

  const handleMessageInvestor = async (interest: InvestorInterest) => {
    if (!firebaseUser || !profile) return;
    try {
      const convId = await getOrCreateConversation({
        myUid: firebaseUser.uid,
        myName: profile.fullName,
        myRole: profile.role,
        otherUid: interest.investorId,
        otherName: interest.investorName,
        otherRole: 'investor',
        contextLabel: `Startup Inquiry: ${interest.startupName}`,
      });
      navigate(`/messages?c=${convId}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start conversation.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Investor Interests</h1>
        <p className="text-sm text-[#94A3B8]">
          Review incoming investment inquiries, accept qualified investors to unlock private pitch documents, and message directly.
        </p>
      </div>

      {interests.length === 0 ? (
        <EmptyState
          title="No investor inquiries yet"
          description="When investors express interest from the Startup Hub, their inquiries will appear here."
        />
      ) : (
        <div className="space-y-4">
          {interests.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-[#151D2E] border border-slate-800 p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-base font-semibold text-[#F8FAFC]">{item.investorName}</div>
                  <div className="text-xs text-[#94A3B8] mt-0.5">
                    Interested in <span className="text-[#F8FAFC]">{item.startupName}</span> · Ticket:{' '}
                    <span className="text-[#3478F6] font-medium">{item.amountRange}</span> ·{' '}
                    {formatDateLabel(item.createdAt)}
                  </div>
                </div>
                <StatusText status={item.status} />
              </div>

              <p className="text-sm text-[#94A3B8] leading-relaxed bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
                {item.message}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleMessageInvestor(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#3478F6]" />
                  Message Investor
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleStatusChange(item, 'reviewing')}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
                  >
                    Mark Reviewing
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStatusChange(item, 'accepted')}
                    className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#0ea572] text-slate-950 text-xs font-semibold"
                  >
                    Accept &amp; Unlock Docs
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStatusChange(item, 'declined')}
                    className="px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs text-[#EF4444] hover:bg-[#EF4444]/10"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function EntrepreneurInvestorDirectoryView() {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [investors, setInvestors] = useState<PublicProfile[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    return subscribePublicProfiles(setInvestors, 'investor');
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return investors.filter((inv) => {
      if (inv.uid === firebaseUser?.uid) return false;
      if (!q) return true;
      return (
        inv.fullName.toLowerCase().includes(q) ||
        (inv.company || '').toLowerCase().includes(q) ||
        (inv.headline || '').toLowerCase().includes(q) ||
        (inv.location || '').toLowerCase().includes(q)
      );
    });
  }, [firebaseUser?.uid, investors, search]);

  const handleConnect = async (inv: PublicProfile) => {
    if (!firebaseUser || !profile) return;
    try {
      const convId = await getOrCreateConversation({
        myUid: firebaseUser.uid,
        myName: profile.fullName,
        myRole: profile.role,
        otherUid: inv.uid,
        otherName: inv.fullName,
        otherRole: inv.role,
        contextLabel: 'Founder Outreach',
      });
      navigate(`/messages?c=${convId}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start conversation.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Investor Directory</h1>
          <p className="text-sm text-[#94A3B8]">
            Browse verified investors on VentureSphere and initiate direct collaboration conversations.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, firm, or region..."
            className="w-full rounded-lg bg-[#151D2E] border border-slate-800 pl-10 pr-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching investors found"
          description="Registered investor profiles will appear here as investors join VentureSphere."
          icon={<Users className="w-5 h-5" />}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((inv) => (
            <div
              key={inv.uid}
              className="rounded-xl bg-[#151D2E] border border-slate-800 p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="text-base font-semibold text-[#F8FAFC]">{inv.fullName}</div>
                <div className="text-xs text-[#3478F6] font-medium">
                  {inv.headline || inv.company || 'Venture Investor'}
                </div>
                {inv.location && <div className="text-xs text-[#94A3B8]">{inv.location}</div>}
                {inv.bio && <p className="text-sm text-[#94A3B8] line-clamp-3 pt-1">{inv.bio}</p>}
              </div>
              <button
                type="button"
                onClick={() => void handleConnect(inv)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                Connect via Messages
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
