import React, { useEffect, useState } from 'react';
import { Check, Upload } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SafeImage } from '../components/SafeImage';
import { saveBusinessSettings } from '../lib/firestoreService';
import { compressImageToDataUrl, isValidImageInput } from '../lib/validation';
import { CURRENCY_OPTIONS, type BusinessSettings } from '../types/models';

interface BrandingPageProps {
  ownerId: string;
  actorEmail: string;
  settings: BusinessSettings;
  hasExistingDoc: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function BrandingPage({
  ownerId,
  actorEmail,
  settings,
  hasExistingDoc,
  onNotify,
}: BrandingPageProps) {
  const [form, setForm] = useState({
    businessName: settings.businessName,
    tagline: settings.tagline || '',
    logoUrl: settings.logoUrl || '',
    email: settings.email || '',
    phone: settings.phone || '',
    address: settings.address || '',
    website: settings.website || '',
    currencyCode: settings.currencyCode,
    currencySymbol: settings.currencySymbol,
    primaryColor: settings.primaryColor,
    accentColor: settings.accentColor,
    invoiceFooter: settings.invoiceFooter || '',
    receiptFooter: settings.receiptFooter || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm({
      businessName: settings.businessName,
      tagline: settings.tagline || '',
      logoUrl: settings.logoUrl || '',
      email: settings.email || '',
      phone: settings.phone || '',
      address: settings.address || '',
      website: settings.website || '',
      currencyCode: settings.currencyCode,
      currencySymbol: settings.currencySymbol,
      primaryColor: settings.primaryColor,
      accentColor: settings.accentColor,
      invoiceFooter: settings.invoiceFooter || '',
      receiptFooter: settings.receiptFooter || '',
    });
  }, [settings]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 160);
      setForm((p) => ({ ...p, logoUrl: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleCurrencyChange = (code: string) => {
    const found = CURRENCY_OPTIONS.find((c) => c.code === code);
    if (found) {
      setForm((p) => ({ ...p, currencyCode: found.code, currencySymbol: found.symbol }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.businessName.trim()) {
      setError('Business name is required.');
      return;
    }
    if (!isValidImageInput(form.logoUrl)) {
      setError('Logo URL must be a valid http(s) URL or uploaded photo.');
      return;
    }
    setSaving(true);
    try {
      await saveBusinessSettings(ownerId, actorEmail, form, hasExistingDoc);
      onNotify('Branding & invoice settings saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight">
            Branding & Invoices
          </h1>
          <p className="text-sm text-[#52615B] mt-1">
            Customize your business logo, colors, currency, and contact details on every invoice, receipt, and report.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-7 bg-white border border-[#E2E6E3] rounded-xl p-6 space-y-5"
        >
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center gap-4 pb-4 border-b border-[#E2E6E3]">
            <SafeImage
              src={form.logoUrl}
              alt={form.businessName}
              mode="logo"
              className="w-16 h-16 rounded-xl object-cover border border-[#E2E6E3]"
            />
            <div className="flex-1 space-y-2">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#CBD3CE] bg-white text-xs font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Logo</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => void handleLogoUpload(e)}
                />
              </label>
              <input
                type="text"
                value={form.logoUrl.startsWith('data:') ? '' : form.logoUrl}
                onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
                placeholder="Or paste HTTPS logo URL"
                className="w-full px-3 py-1.5 text-xs border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Business Name *</label>
              <input
                type="text"
                required
                value={form.businessName}
                onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Tagline</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Business Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Phone Number</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Website / Handle</label>
              <input
                type="text"
                value={form.website}
                onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                placeholder="choobylaprospera.com"
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Business Currency</label>
              <select
                value={form.currencyCode}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Business Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Primary Brand Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.primaryColor}
                  onChange={(e) => setForm((p) => ({ ...p, primaryColor: e.target.value }))}
                  className="w-10 h-9 rounded border border-[#E2E6E3] cursor-pointer"
                />
                <input
                  type="text"
                  value={form.primaryColor}
                  onChange={(e) => setForm((p) => ({ ...p, primaryColor: e.target.value }))}
                  className="flex-1 px-3 py-2 text-sm font-mono border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Accent Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.accentColor}
                  onChange={(e) => setForm((p) => ({ ...p, accentColor: e.target.value }))}
                  className="w-10 h-9 rounded border border-[#E2E6E3] cursor-pointer"
                />
                <input
                  type="text"
                  value={form.accentColor}
                  onChange={(e) => setForm((p) => ({ ...p, accentColor: e.target.value }))}
                  className="flex-1 px-3 py-2 text-sm font-mono border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Invoice Footer Note</label>
            <textarea
              rows={2}
              value={form.invoiceFooter}
              onChange={(e) => setForm((p) => ({ ...p, invoiceFooter: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Receipt Footer Note</label>
            <textarea
              rows={2}
              value={form.receiptFooter}
              onChange={(e) => setForm((p) => ({ ...p, receiptFooter: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Branding Settings'}</span>
            </button>
          </div>
        </form>

        {/* Live Branded Invoice Header Preview */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
              Live Invoice & Receipt Preview
            </div>
            <div
              className="p-6 text-white flex items-center justify-between gap-4"
              style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(form.primaryColor) ? form.primaryColor : '#0E4B3A' }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <SafeImage
                  src={form.logoUrl}
                  alt={form.businessName}
                  mode="logo"
                  className="w-11 h-11 rounded-lg object-cover border border-white/25"
                />
                <div className="min-w-0">
                  <p className="font-display text-2xl font-semibold leading-none truncate">
                    {form.businessName || 'Your Business'}
                  </p>
                  <p className="text-[11px] text-white/80 mt-1 truncate">
                    {form.tagline || 'Personal Shopping Atelier'}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] tracking-widest uppercase text-white/75">Invoice</p>
                <p className="font-mono text-xs mt-0.5">CLP-1001</p>
              </div>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="flex items-center justify-between text-xs text-[#52615B]">
                <span>{form.email || 'owner@business.com'}</span>
                <span>{form.phone || '+1 555 0100'}</span>
              </div>
              <div
                className="flex items-center justify-between pt-3 border-t-2 font-semibold text-[#14201C]"
                style={{ borderColor: /^#[0-9a-fA-F]{6}$/.test(form.accentColor) ? form.accentColor : '#A68A4F' }}
              >
                <span>Sample Total</span>
                <span className="font-mono-num">{form.currencySymbol}155,000.00</span>
              </div>
              <p className="text-xs text-[#52615B] leading-relaxed">
                {form.invoiceFooter || 'Thank you for your business.'}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E2E6E3] rounded-xl p-5 text-xs text-[#52615B] space-y-2 leading-relaxed">
            <p className="font-semibold text-[#14201C] text-sm">Install on Mobile & Desktop</p>
            <p>
              Chooby la prospera works as an installable Progressive Web App on Android, iPhone, and
              desktop browsers. On Android or Chrome, click <strong>Install App</strong> when
              available. On iPhone Safari, tap <strong>Share → Add to Home Screen</strong>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
