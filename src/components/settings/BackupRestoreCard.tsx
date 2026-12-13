import React, {useRef, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  Lock,
  Upload,
} from 'lucide-react';
import type {TeamRole} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {
  exportFullDexieBackup,
  restoreValidatedBackup,
  validateBackupJsonFile,
  type ValidatedBackupPreview,
} from '../../lib/backupRestore';

interface BackupRestoreCardProps {
  language: Language;
  actorName: string;
  activeRole: TeamRole;
  canEdit: boolean;
}

export const BackupRestoreCard: React.FC<BackupRestoreCardProps> = ({
  language,
  actorName,
  activeRole,
  canEdit,
}) => {
  const isHi = language === 'hi';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [busy, setBusy] = useState<'export' | 'validate' | 'restore' | null>(null);
  const [preview, setPreview] = useState<ValidatedBackupPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleExport = async () => {
    setError(null);
    setSuccess(null);
    setBusy('export');
    try {
      const res = await exportFullDexieBackup();
      setSuccess(
        isHi
          ? `पूरा डेटाबेस बैकअप "${res.fileName}" डाउनलोड हो गया (${res.totalRecords} रिकॉर्ड)।`
          : `Exported full local backup "${res.fileName}" (${res.totalRecords} total records).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export JSON backup.');
    } finally {
      setBusy(null);
    }
  };

  const handleChooseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setSuccess(null);
    setPreview(null);
    setBusy('validate');
    try {
      const validated = await validateBackupJsonFile(file);
      setPreview(validated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup schema validation failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleConfirmRestore = async () => {
    if (!preview) return;
    setError(null);
    setSuccess(null);
    setBusy('restore');
    try {
      const restoredCount = await restoreValidatedBackup({
        preview,
        actorName,
        actorRole: activeRole,
      });
      setPreview(null);
      setSuccess(
        isHi
          ? `बैकअप सफलतापूर्वक रिस्टोर हो गया (${restoredCount} रिकॉर्ड)।`
          : `Restored ${restoredCount} validated records into local IndexedDB.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore backup.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[#2563EB]" />
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi
                ? 'पूर्ण स्थानीय JSON बैकअप और रिस्टोर'
                : 'Full Local JSON Backup & Schema-Validated Restore'}
            </h3>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'संपूर्ण Dexie डेटाबेस को .json फ़ाइल में एक्सपोर्ट करें या सत्यापित बैकअप से एक क्लिक में रिस्टोर करें।'
              : 'Export your entire offline Dexie database as a portable .json snapshot, or restore from a validated backup file.'}
          </p>
        </div>

        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleExport()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>
                {busy === 'export'
                  ? 'Exporting…'
                  : isHi
                    ? 'JSON बैकअप डाउनलोड करें'
                    : 'Export Backup (.json)'}
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleChooseFile(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="h-4 w-4 text-[#2563EB]" />
              <span>
                {busy === 'validate'
                  ? 'Validating…'
                  : isHi
                    ? 'JSON बैकअप रिस्टोर करें'
                    : 'Restore Backup (.json)'}
              </span>
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F59E0B]">
            <Lock className="h-4 w-4" />
            <span>Owner / Manager role required</span>
          </div>
        )}
      </div>

      {/* Schema-Validated Preview Confirmation Box */}
      {preview && canEdit && (
        <div className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-[#0F172A]">
                Backup Schema Validated (v{preview.schemaVersion})
              </div>
              <div className="text-xs text-slate-600">
                Exported: {preview.exportedAt} · Total Records:{' '}
                <strong className="font-mono">{preview.totalRecords}</strong>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy === 'restore'}
                onClick={() => void handleConfirmRestore()}
                className="min-h-[38px] rounded-xl bg-[#2563EB] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {busy === 'restore' ? 'Restoring…' : 'Confirm & Replace Local Store'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-700">
            {Object.entries(preview.tableCounts)
              .filter(([, count]) => count > 0)
              .map(([tbl, count]) => (
                <span key={tbl}>
                  {tbl}: <strong>{count}</strong>
                </span>
              ))}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{success}</span>
        </div>
      )}
    </section>
  );
};
