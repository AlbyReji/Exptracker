import { useState } from 'react';
import { Check, Cloud, CloudOff, Copy, RefreshCw, UploadCloud, X } from 'lucide-react';
import appsScriptSource from '../../google-apps-script/Code.gs?raw';

export default function GoogleSheetModal({
  isOpen,
  onClose,
  scriptUrl,
  sheetName,
  onConnect,
  onDisconnect,
  onRefresh,
  onSyncLocalToSheet,
  busy,
}) {
  const [urlInput, setUrlInput] = useState(scriptUrl || '');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState(null);

  if (!isOpen) return null;

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptSource);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Could not copy automatically. See google-apps-script/Code.gs.' });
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
      const name = await onConnect(urlInput.trim());
      setFeedback({ type: 'success', text: `Connected to "${name}"!` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handlePushLocal = async () => {
    setFeedback(null);
    try {
      await onSyncLocalToSheet();
      setFeedback({ type: 'success', text: 'Local expenses & EMIs pushed to Google Sheet!' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gs-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title-group">
            {scriptUrl ? <Cloud size={20} className="text-emerald" /> : <CloudOff size={20} className="muted" />}
            <div>
              <h2 id="gs-modal-title">Google Sheets Data Sync</h2>
              <p className="muted">
                {scriptUrl
                  ? `Connected to ${sheetName || 'Google Sheet'}`
                  : 'Currently using Local Browser Storage (Demo Mode)'}
              </p>
            </div>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <form onSubmit={handleConnect} className="gs-form">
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
                    onClick={onRefresh}
                    disabled={busy}
                  >
                    <RefreshCw size={15} /> Refresh
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handlePushLocal}
                    disabled={busy}
                    title="Overwrite the Google Sheet with your current local data"
                  >
                    <UploadCloud size={15} /> Push Local Data
                  </button>
                  <button
                    type="button"
                    className="btn-ghost danger"
                    onClick={() => {
                      onDisconnect();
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
            <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}>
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
                <code>Expenses</code> and <code>EMIs</code> are created automatically!
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
