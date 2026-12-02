import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail, ShieldCheck } from 'lucide-react';
import { useToast } from '../context/ToastContext.tsx';
import { contactFormSchema } from '../lib/validation.ts';
import { submitContactInquiry } from '../services/firestoreService.ts';

export function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">
      <div className="space-y-4">
        <p className="text-xs font-medium uppercase tracking-wider text-[#3478F6]">About VentureSphere</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F8FAFC]">
          Connecting Ideas, Empowering Entrepreneurs, Building the Future.
        </h1>
        <p className="text-base text-[#94A3B8] leading-relaxed max-w-3xl">
          VentureSphere brings digital commerce, early-stage startup discovery, investor collaboration, and verified platform governance into a single integrated architecture.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-2">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Role-Isolated Workspaces</h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Customers, sellers, entrepreneurs, investors, and administrators operate with strictly verified identities and Firestore security boundaries.
          </p>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-2">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Transparent Commerce</h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Authoritative inventory validation, server-side checkout verification, and modular payment gateway architecture keep every transaction auditable.
          </p>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-2">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Confidential Venture Data</h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Public startup profiles accelerate discovery while private pitch decks and financial files stay locked until explicitly authorized by founders.
          </p>
        </div>
      </div>

      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Ready to join the ecosystem?</h3>
            <p className="text-sm text-[#94A3B8] mt-0.5">
              Explore live marketplace products or register a workspace tailored to your role.
            </p>
          </div>
        </div>
        <Link
          to="/register"
          className="px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium whitespace-nowrap"
        >
          Get Started
        </Link>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const parsed = contactFormSchema.safeParse({ name, email, subject, message });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Please check the form fields.');
      return;
    }

    setSubmitting(true);
    try {
      await submitContactInquiry(parsed.data);
      setSubmitted(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
      showToast('Inquiry submitted to VentureSphere administration.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      <div className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-wider text-[#3478F6]">Contact Us</p>
        <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">Get in Touch with VentureSphere</h1>
        <p className="text-sm sm:text-base text-[#94A3B8] max-w-2xl">
          Questions about seller onboarding, startup verification, or enterprise partnerships? Send an inquiry directly to the administration desk.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#F8FAFC]">
            <Mail className="w-4 h-4 text-[#6654F1]" />
            <span>Platform Support</span>
          </div>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Inquiries submitted here are stored in Firestore and reviewed directly inside the Administrator Reports &amp; Inquiries console.
          </p>
        </div>

        <div className="md:col-span-2 rounded-xl bg-[#151D2E] border border-slate-800 p-6">
          {submitted ? (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-[#10B981] mx-auto" />
              <h2 className="text-lg font-semibold text-[#F8FAFC]">Inquiry Received</h2>
              <p className="text-sm text-[#94A3B8]">
                Thank you for contacting VentureSphere. Our administrative team will review your message shortly.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="mt-2 px-4 py-2 rounded-lg border border-slate-700 text-sm text-[#F8FAFC] hover:bg-slate-800"
              >
                Send Another Inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-2.5 text-sm text-red-200">
                  {errorMsg}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="contact-name" className="text-xs font-medium text-[#94A3B8]">
                    Full Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-email" className="text-xs font-medium text-[#94A3B8]">
                    Email Address
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-subject" className="text-xs font-medium text-[#94A3B8]">
                  Subject
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-message" className="text-xs font-medium text-[#94A3B8]">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit Inquiry'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">Privacy Policy</h1>
      <p className="text-sm text-[#94A3B8]">Last updated: November 2026</p>
      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4 text-sm text-[#94A3B8] leading-relaxed">
        <p>
          VentureSphere isolates personally identifiable information (email addresses, contact numbers, and shipping details) in role-protected Firestore collections accessible only to the account owner and authorized platform administrators.
        </p>
        <p>
          Payment card details are never stored on VentureSphere servers. All card transactions are processed exclusively through Stripe-hosted Checkout sessions with server-side signature verification.
        </p>
        <p>
          Private startup pitch decks and financial projections remain restricted to the originating entrepreneur until explicit investor document access is granted.
        </p>
      </div>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">Terms and Conditions</h1>
      <p className="text-sm text-[#94A3B8]">Last updated: November 2026</p>
      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4 text-sm text-[#94A3B8] leading-relaxed">
        <p>
          By creating an account on VentureSphere, you agree to provide accurate identity information, maintain verified email status, and abide by role-specific marketplace and startup disclosure standards.
        </p>
        <p>
          Investor expressions of interest logged in the Startup Hub represent exploratory business introductions only and do not constitute regulated securities offerings or binding financial commitments.
        </p>
        <p>
          Platform administrators reserve the right to suspend accounts, products, or startup listings that violate accuracy, safety, or compliance requirements.
        </p>
      </div>
    </div>
  );
}
