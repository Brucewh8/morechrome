import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Save } from 'lucide-react';
import { API_BASE } from '../config';

export default function SettingsModal({ onClose }) {
  const [globalProxyBypass, setGlobalProxyBypass] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await axios.get(`${API_BASE}/settings`);
      if (res.data && res.data.globalProxyBypass) {
        setGlobalProxyBypass(res.data.globalProxyBypass);
      }
    } catch (e) {
      console.error("Failed to fetch settings", e);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage('');
    try {
      await axios.post(`${API_BASE}/settings`, { globalProxyBypass });
      setMessage('Settings saved successfully!');
      setTimeout(() => {
        onClose();
      }, 1000);
    } catch (e) {
      setMessage('Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        
        <div className="flex justify-between items-center p-6 border-b border-slate-100">
          <h2 className="text-xl font-semibold text-slate-800">
            Global Settings
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-5 flex flex-col max-h-[80vh] overflow-y-auto">
          {loading ? (
             <div className="text-sm text-slate-500 text-center py-4">Loading settings...</div>
          ) : (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Global Proxy Blacklist (Bypass List)</label>
              <textarea 
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all resize-none h-32 text-sm text-slate-700 font-mono"
                value={globalProxyBypass}
                onChange={e => setGlobalProxyBypass(e.target.value)}
                placeholder={"example.com\\n127.0.0.1\\n192.168.1.1\\n*.local"}
              />
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                 Enter IPs or Domains that should bypass the proxies configured in the profiles. One per line or comma-separated. Use * for wildcards (e.g., *.local).
              </p>
            </div>
          )}

          {message && (
             <div className={`text-sm text-center ${message.includes('success') ? 'text-green-600' : 'text-rose-600'}`}>
                {message}
             </div>
          )}

          <div className="pt-4 flex gap-3 mt-auto border-t border-slate-100">
            <button 
              type="button" 
              onClick={onClose}
              className="flex-1 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors font-medium"
            >
              Cancel
            </button>
            <button 
              onClick={handleSave}
              disabled={loading || saving}
              className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Save size={18} />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
