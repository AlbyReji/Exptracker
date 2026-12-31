import { useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  UploadCloud,
} from 'lucide-react';
import appsScriptSource from '../../google-apps-script/Code.gs?raw';
import { CURRENCIES } from '../utils/format';

export default function SettingsView({
  theme,
  onToggleTheme,
  currency,
  onChangeCurrency,
  scriptUrl,
  sheetName,
  onConnectSheet,
  onDisconnectSheet,
  onRefreshSheet,
  onSyncLocalToSheet,
  onRequestReset,
  isAllEmpty,
  busy,
}) {
  const [urlInput, setUrlInput] = useState(scriptUrl || '');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptSource);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not copy automatically. See google-apps-script/Code.gs.',
      });
    }
  };

  const handleConnect = async (e) => {
    e.preventDefault();
    setFeedback(null);
    if (!urlInput.trim()) {
      setFeedback({ type: 'error', text: 'Please paste your Google Apps Script Web App URL.' });
      return;
    }
    try {
      const name = await onConnectSheet(urlInput.trim());
      setFeedback({ type: 'success', text: `Connected to "${name}"!` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handlePushLocal = async () => {
    setFeedback(null);
    try {
      await onSyncLocalToSheet();
      setFeedback({ type: 'success', text: 'Local data pushed to Google Sheet!' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="view-stack">
      <div className="settings-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3>Appearance &amp; Currency</h3>
              <p className="muted">Customize theme and display currency</p>
            </div>
          </div>

          <div className="settings-list">
            <div className="setting-row">
              <div>
                <div className="cell-title">Theme Mode</div>
                <div className="cell-sub">
                  Currently using {theme === 'dark' ? 'Dark' : 'Light'} mode
                </div>
              </div>
              <button type="button" className="btn-secondary" onClick={onToggleTheme}>
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
              </button>
            </div>

            <div className="setting-row">
              <div>
                <div className="cell-title">Display Currency</div>
                <div className="cell-sub">Applied across all KPIs, charts, and tables</div>
              </div>
              <select
                className="currency-select"
                value={currency}
                onChange={(e) => onChangeCurrency(e.target.value)}
                aria-label="Currency"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h3>Data Management</h3>
              <p className="muted">Clear stored transactions, EMIs, and debts</p>
            </div>
          </div>

          <div className="settings-list">
            <div className="setting-row">
              <div>
                <div className="cell-title">Reset All Data</div>
                <div className="cell-sub">
                  {scriptUrl
                    ? 'Clears both local storage and your connected Google Sheet.'
                    : 'Clears all locally stored entries.'}
                </div>
              </div>
              <button
                type="button"
                className="btn-danger"
                onClick={onRequestReset}
                disabled={busy || isAllEmpty}
              >
                <RotateCcw size={15} />
                Reset Data
              </button>
            </div>
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div className="modal-title-group">
            {scriptUrl ? (
              <Cloud size={20} className="text-emerald" />
            ) : (
              <CloudOff size={20} className="muted" />
            )}
            <div>
              <h3>Google Sheets Sync</h3>
              <p className="muted">
                {scriptUrl
                  ? `Connected to ${sheetName || 'Google Sheet'}`
                  : 'Currently using Local Browser Storage'}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleConnect} className="gs-form" style={{ marginBottom: '1rem' }}>
          <label>
            <span>Google Apps Script Web App URL</span>
            <input
              type="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
          </label>

          <div className="gs-actions">
            <button type="submit" className="btn-primary" disabled={busy}>
              {scriptUrl ? 'Update & Test Connection' : 'Connect Google Sheet'}
            </button>

            {scriptUrl && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onRefreshSheet}
                  disabled={busy}
                >
                  <RefreshCw size={15} className={busy ? 'spin' : ''} /> Refresh from Sheet
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handlePushLocal}
                  disabled={busy}
                >
                  <UploadCloud size={15} /> Push Local Data
                </button>
                <button
                  type="button"
                  className="btn-ghost danger"
                  onClick={() => {
                    onDisconnectSheet();
                    setUrlInput('');
                    setFeedback({ type: 'success', text: 'Disconnected. Switched to Local Mode.' });
                  }}
                  disabled={busy}
                >
                  Disconnect
                </button>
              </>
            )}
          </div>
        </form>

        {feedback && (
          <div
            className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}
            style={{ marginBottom: '1rem' }}
          >
            {feedback.text}
          </div>
        )}

        <div className="setup-steps">
          <div className="setup-steps-header">
            <h3>2-Minute Google Sheet Setup</h3>
            <button type="button" className="btn-secondary btn-sm" onClick={handleCopyScript}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied Code.gs!' : 'Copy Apps Script (Code.gs)'}
            </button>
          </div>
          <ol>
            <li>
              Create a new spreadsheet at{' '}
              <a href="https://sheets.new" target="_blank" rel="noreferrer">
                sheets.new
              </a>
              .
            </li>
            <li>
              Open <strong>Extensions → Apps Script</strong>, replace the code with the copied{' '}
              <code>Code.gs</code>, and save.
            </li>
            <li>
              Click <strong>Deploy → New deployment</strong>, choose type <strong>Web app</strong>.
            </li>
            <li>
              Set <em>Execute as</em>: <strong>Me</strong> and <em>Who has access</em>:{' '}
              <strong>Anyone</strong>, then click <strong>Deploy</strong> and authorize.
            </li>
            <li>
              Copy the <strong>Web app URL</strong> and paste it above. Tabs{' '}
              <code>Transactions</code>, <code>EMIs</code>, and <code>Debts</code> are created
              automatically!
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
