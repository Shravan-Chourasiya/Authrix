import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { CodeDisplay } from '@/components/ui/CodeDisplay';
import { apiInstance } from '@/lib/axiosInstance';
import { API_ENDPOINTS } from '@/constants';
import { toast } from 'sonner';
import type { ApiKeyCreationResult } from '@/types';

/**
 * Scopes are constrained by the ApiKey schema's own enum
 * (Backend/src/modules/auth/models/apikey.schema.ts) — a value outside this list
 * is accepted by request validation and then rejected by the database.
 */
const AVAILABLE_SCOPES = ['read', 'write', 'delete', 'admin'] as const;

const ENVIRONMENT_OPTIONS = [
  { value: 'development', label: 'Development' },
  { value: 'test', label: 'Test' },
  { value: 'production', label: 'Production' },
];

const NAME_MIN = 5;
const NAME_MAX = 50;
const DESCRIPTION_MIN = 10;
const DESCRIPTION_MAX = 300;

const fieldErrors = (form: {
  name: string;
  description: string;
  scopes: string[];
  allowedIPs: string;
}): Record<string, string> => {
  const errors: Record<string, string> = {};
  const name = form.name.trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    errors.name = `Name must be between ${NAME_MIN} and ${NAME_MAX} characters.`;
  }
  const description = form.description.trim();
  if (
    description.length > 0 &&
    (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX)
  ) {
    errors.description = `Description must be between ${DESCRIPTION_MIN} and ${DESCRIPTION_MAX} characters, or left empty.`;
  }
  if (form.scopes.length === 0) {
    errors.scopes = 'Select at least one scope.';
  }
  const invalidIps = form.allowedIPs
    .split(',')
    .map((ip) => ip.trim())
    .filter((ip) => ip.length > 0 && !/^[0-9a-fA-F:.]{3,45}$/.test(ip));
  if (invalidIps.length > 0) {
    errors.allowedIPs = `Not a valid address: ${invalidIps.join(', ')}`;
  }
  return errors;
};

interface ApiKeyCreationFormProps {
  onClose: () => void;
  /** Called after a key is successfully created, so the list can refresh. */
  onSuccess: () => void;
}

const ApiKeyCreationForm = ({ onClose, onSuccess }: ApiKeyCreationFormProps) => {
  const [form, setForm] = useState({
    name: '',
    description: '',
    env: 'development' as 'production' | 'development' | 'test',
    scopes: ['read'] as string[],
    allowedIPs: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<ApiKeyCreationResult | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);

  const toggleScope = (scope: string) => {
    setForm((prev) => ({
      ...prev,
      scopes: prev.scopes.includes(scope)
        ? prev.scopes.filter((s) => s !== scope)
        : [...prev.scopes, scope],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = fieldErrors(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    try {
      setCreating(true);
      const allowedIPs = form.allowedIPs
        .split(',')
        .map((ip) => ip.trim())
        .filter((ip) => ip.length > 0);

      const res = await apiInstance.post(API_ENDPOINTS.APIKEY.CREATE, {
        name: form.name.trim(),
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        env: form.env,
        scopes: form.scopes,
        ...(allowedIPs.length > 0 ? { allowedIPs } : {}),
      });

      setCreated(res.data.data as ApiKeyCreationResult);
      onSuccess();
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Could not create the API key.';
      toast.error(message);
    } finally {
      setCreating(false);
    }
  };

  // The plaintext key is returned exactly once and cannot be retrieved later.
  if (created) {
    return (
      <div className="space-y-4">
        <div className="flex gap-3 rounded-md border border-warning/40 bg-warning-container p-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p className="text-sm text-on-surface">
            This is the only time this key will be shown. Copy it now and store it
            somewhere safe — Authrix stores only a hash and cannot display it again.
          </p>
        </div>

        <CodeDisplay value={created.apiKey} />

        <label className="flex items-center gap-2 text-sm text-secondary">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            className="rounded border-outline"
          />
          I have stored this key securely
        </label>

        <div className="flex justify-end">
          <Button onClick={onClose} disabled={!acknowledged}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <Input
        label="Key name"
        value={form.name}
        onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
        placeholder="e.g. Production API"
        error={errors.name}
        autoFocus
      />

      <Input
        label="Description (optional)"
        value={form.description}
        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
        placeholder="What this key is used for"
        error={errors.description}
      />

      <Select
        label="Environment"
        value={form.env}
        options={ENVIRONMENT_OPTIONS}
        onValueChange={(value) =>
          setForm((p) => ({ ...p, env: value as typeof p.env }))
        }
      />

      <fieldset>
        <legend className="mb-2 block text-sm font-medium text-on-surface">
          Scopes
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {AVAILABLE_SCOPES.map((scope) => (
            <label
              key={scope}
              className="flex items-center gap-2 rounded-md border border-outline-variant px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                checked={form.scopes.includes(scope)}
                onChange={() => toggleScope(scope)}
                className="rounded border-outline"
              />
              <code className="text-code text-on-surface">{scope}</code>
            </label>
          ))}
        </div>
        {errors.scopes && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {errors.scopes}
          </p>
        )}
      </fieldset>

      <Input
        label="Allowed IP addresses (optional)"
        value={form.allowedIPs}
        onChange={(e) => setForm((p) => ({ ...p, allowedIPs: e.target.value }))}
        placeholder="203.0.113.4, 198.51.100.7"
        hint="Comma separated. Leave empty to allow any address."
        error={errors.allowedIPs}
      />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={creating}>
          {creating ? 'Creating…' : 'Create key'}
        </Button>
      </div>
    </form>
  );
};

export default ApiKeyCreationForm;
