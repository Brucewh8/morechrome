import React, { useState } from 'react';
import { X, ShieldAlert } from 'lucide-react';

function formatProxyLabel(proxy) {
  if (!proxy) return 'Direct';
  return `${proxy.type}://${proxy.host}:${proxy.port}`;
}

export default function ProfileForm({ initialData, proxies, onClose, onSave }) {
  const [formData, setFormData] = useState({
    name: initialData?.name || '',
    notes: initialData?.notes || '',
    userAgent: initialData?.userAgent || '',
    timezone: initialData?.timezone || 'Asia/Tokyo',
    language: initialData?.language || 'en-US'
  });
  const [selectedProxyId, setSelectedProxyId] = useState(initialData?.proxyId || '');

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      ...formData,
      proxyId: selectedProxyId || null
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="flex justify-between items-center p-6 border-b border-slate-100">
          <h2 className="text-xl font-semibold text-slate-800">
            {initialData ? 'Edit Profile' : 'New Profile'}
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 flex flex-col max-h-[80vh] overflow-y-auto">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Profile Name *</label>
            <input
              required
              autoFocus
              className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g. Airdrop Account 1"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all resize-none h-20"
              value={formData.notes}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Optional notes..."
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Timezone</label>
              <input
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-sm outline-none"
                value={formData.timezone}
                onChange={e => setFormData({ ...formData, timezone: e.target.value })}
                placeholder="e.g. America/New_York"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Language</label>
              <input
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-sm outline-none"
                value={formData.language}
                onChange={e => setFormData({ ...formData, language: e.target.value })}
                placeholder="e.g. en-US"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">User-Agent</label>
            <input
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-sm outline-none"
              value={formData.userAgent}
              onChange={e => setFormData({ ...formData, userAgent: e.target.value })}
              placeholder="Leave empty for random UA"
            />
          </div>

          <div className="border-t border-slate-100 pt-5 mt-2 space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Proxy</label>
              <select
                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                value={selectedProxyId}
                onChange={e => setSelectedProxyId(e.target.value)}
              >
                <option value="">Direct / No Proxy</option>
                {proxies.map(proxy => (
                  <option key={proxy.id} value={proxy.id}>
                    {proxy.name || `${proxy.host}:${proxy.port}`} ({formatProxyLabel(proxy)})
                  </option>
                ))}
              </select>
            </div>

            {selectedProxyId ? (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
                {(() => {
                  const proxy = proxies.find(item => item.id === selectedProxyId);
                  if (!proxy) {
                    return 'Selected proxy is no longer available.';
                  }

                  return (
                    <div className="space-y-1">
                      <div className="font-medium">{proxy.name || `${proxy.host}:${proxy.port}`}</div>
                      <div className="flex items-center gap-2 text-xs text-indigo-600">
                        {proxy.username ? <ShieldAlert size={12} /> : null}
                        <span>{formatProxyLabel(proxy)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                This profile will launch with a direct connection.
              </div>
            )}

            {proxies.length === 0 ? (
              <p className="text-xs text-slate-500">
                No saved proxies yet. You can still save this profile as Direct and add proxies from the main panel.
              </p>
            ) : null}
          </div>

          <div className="pt-4 flex gap-3 mt-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
            >
              {initialData ? 'Save Changes' : 'Create Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
