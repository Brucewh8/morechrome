import React, { useState } from 'react';
import { Edit2, Plus, Save, ShieldAlert, Trash2, X } from 'lucide-react';

const EMPTY_PROXY_FORM = {
  name: '',
  type: 'http',
  host: '',
  port: '',
  username: '',
  password: ''
};

function getProxyForm(proxy) {
  if (!proxy) {
    return { ...EMPTY_PROXY_FORM };
  }

  return {
    name: proxy.name || '',
    type: proxy.type || 'http',
    host: proxy.host || '',
    port: proxy.port || '',
    username: proxy.username || '',
    password: proxy.password || ''
  };
}

function formatProxyAddress(proxy) {
  return `${proxy.type}://${proxy.host}:${proxy.port}`;
}

export default function ProxyManagerModal({ proxies, onClose, onCreate, onUpdate, onDelete }) {
  const [editingProxyId, setEditingProxyId] = useState(null);
  const [formData, setFormData] = useState({ ...EMPTY_PROXY_FORM });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const editingProxy = editingProxyId
    ? proxies.find(proxy => proxy.id === editingProxyId) || null
    : null;

  const resetForm = () => {
    setEditingProxyId(null);
    setFormData({ ...EMPTY_PROXY_FORM });
  };

  const beginCreate = () => {
    resetForm();
    setFeedback(null);
  };

  const beginEdit = (proxy) => {
    setEditingProxyId(proxy.id);
    setFormData(getProxyForm(proxy));
    setFeedback(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      if (editingProxy) {
        await onUpdate(editingProxy.id, formData);
        setFeedback({ type: 'success', text: 'Proxy updated successfully.' });
      } else {
        await onCreate(formData);
        setFeedback({ type: 'success', text: 'Proxy created successfully.' });
      }

      resetForm();
    } catch (e) {
      setFeedback({
        type: 'error',
        text: e.response?.data?.error || 'Failed to save proxy.'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (proxy) => {
    if (proxy.usageCount > 0) {
      setFeedback({
        type: 'error',
        text: 'This proxy is still referenced by profiles and cannot be deleted.'
      });
      return;
    }

    if (!confirm(`Delete proxy "${proxy.name || proxy.host}"?`)) {
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      await onDelete(proxy.id);
      if (editingProxyId === proxy.id) {
        resetForm();
      }
      setFeedback({ type: 'success', text: 'Proxy deleted successfully.' });
    } catch (e) {
      setFeedback({
        type: 'error',
        text: e.response?.data?.error || 'Failed to delete proxy.'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-6xl overflow-hidden">
        <div className="flex justify-between items-center p-6 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-semibold text-slate-800">Proxy Manager</h2>
            <p className="text-sm text-slate-500 mt-1">Create shared proxies and reuse them across profiles.</p>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="grid gap-0 lg:grid-cols-[1.3fr_0.9fr]">
          <div className="border-b border-slate-100 lg:border-b-0 lg:border-r border-slate-100">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Saved Proxies</h3>
                <p className="text-xs text-slate-500 mt-1">{proxies.length} total</p>
              </div>
              <button
                type="button"
                onClick={beginCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
              >
                <Plus size={16} />
                <span>New Proxy</span>
              </button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto">
              {proxies.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-500">
                  No proxies created yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {proxies.map(proxy => (
                    <div
                      key={proxy.id}
                      className={`px-6 py-4 transition-colors ${editingProxyId === proxy.id ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <div className="font-medium text-slate-800 truncate">
                              {proxy.name || `${proxy.host}:${proxy.port}`}
                            </div>
                            {proxy.username ? <ShieldAlert size={14} className="text-indigo-500 shrink-0" /> : null}
                          </div>
                          <div className="text-sm text-slate-500 mt-1 break-all">{formatProxyAddress(proxy)}</div>
                          <div className="text-xs text-slate-400 mt-2">
                            Used by {proxy.usageCount} profile{proxy.usageCount === 1 ? '' : 's'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => beginEdit(proxy)}
                            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Edit proxy"
                          >
                            <Edit2 size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(proxy)}
                            disabled={saving || proxy.usageCount > 0}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                            title={proxy.usageCount > 0 ? 'This proxy is in use and cannot be deleted' : 'Delete proxy'}
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="p-6">
            <div className="mb-5">
              <h3 className="text-sm font-semibold text-slate-800">
                {editingProxy ? 'Edit Proxy' : 'New Proxy'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Notes are shown in the profile selector. The same proxy can be shared by multiple profiles.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Remark *</label>
                <input
                  required
                  className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. US Residential 01"
                />
              </div>

              <div className="grid grid-cols-[120px_1fr] gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Protocol</label>
                  <select
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none"
                    value={formData.type}
                    onChange={e => setFormData({ ...formData, type: e.target.value })}
                  >
                    <option value="http">HTTP</option>
                    <option value="socks5">SOCKS5</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Host / IP</label>
                  <input
                    required
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                    value={formData.host}
                    onChange={e => setFormData({ ...formData, host: e.target.value })}
                    placeholder="127.0.0.1"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Port</label>
                <input
                  required
                  type="number"
                  min="1"
                  className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                  value={formData.port}
                  onChange={e => setFormData({ ...formData, port: e.target.value })}
                  placeholder="8080"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
                  <input
                    autoComplete="off"
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                    value={formData.username}
                    onChange={e => setFormData({ ...formData, username: e.target.value })}
                    placeholder="Optional"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    autoComplete="off"
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                    value={formData.password}
                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                    placeholder="Optional"
                  />
                </div>
              </div>

              {feedback ? (
                <div className={`rounded-lg px-4 py-3 text-sm ${feedback.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'}`}>
                  {feedback.text}
                </div>
              ) : null}

              <div className="flex gap-3 pt-2">
                {editingProxy ? (
                  <button
                    type="button"
                    onClick={beginCreate}
                    className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors font-medium"
                  >
                    Cancel Edit
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Save size={18} />
                  <span>{saving ? 'Saving...' : editingProxy ? 'Save Proxy' : 'Create Proxy'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
