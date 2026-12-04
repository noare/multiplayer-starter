'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';

export type TeamPickerMember = {
  email: string;
  name: string;
  role?: string;
};

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  minHeight?: number;
};

export type MentionInputHandle = {
  focus: () => void;
};

/**
 * Textarea wrapper with an @-mention picker.
 *
 * UX:
 *   - Type "@" → dropdown of team members appears anchored to the caret
 *   - Keep typing → list filters by name and email
 *   - ↑/↓ to navigate, Enter or Tab to insert, Esc to dismiss
 *   - Inserts "@<email> " (trailing space) so it parses as a mention
 *   - ⌘↩/Ctrl↩ submits the form (calls onSubmit)
 */
export const MentionInput = forwardRef<MentionInputHandle, Props>(function MentionInput(
  { value, onChange, onSubmit, placeholder, autoFocus, className, minHeight = 64 },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [team, setTeam] = useState<TeamPickerMember[]>([]);
  const [picker, setPicker] = useState<{
    triggerStart: number;
    query: string;
    left: number;
    // Anchor either from top (when picker sits below the textarea) or from
    // bottom (when it flips above) — flipped anchoring lets the picker grow
    // upward from just above the textarea instead of reserving a fixed max
    // height worth of space, which left a visible gap with short lists.
    top?: number;
    bottom?: number;
  } | null>(null);
  const [active, setActive] = useState(0);

  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
  }));

  useEffect(() => {
    let cancel = false;
    fetch('/api/team')
      .then((r) => r.json())
      .then((d: { members: TeamPickerMember[] }) => !cancel && setTeam(d.members ?? []))
      .catch(() => {
        /* picker degrades to free-text */
      });
    return () => {
      cancel = true;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!picker) return [] as TeamPickerMember[];
    const q = picker.query.toLowerCase();
    if (!q) return team.slice(0, 6);
    return team
      .filter((m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q))
      .slice(0, 6);
  }, [picker, team]);

  // Reset selection when filter changes
  useEffect(() => {
    setActive(0);
  }, [picker?.query]);

  const updatePicker = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const caret = ta.selectionStart ?? 0;
    const before = value.slice(0, caret);
    // Look back for an "@" that starts (or is preceded by whitespace)
    const atIdx = before.lastIndexOf('@');
    if (atIdx === -1) {
      setPicker(null);
      return;
    }
    const prevChar = atIdx === 0 ? ' ' : before.charAt(atIdx - 1);
    const startsWord = /[\s]/.test(prevChar);
    if (!startsWord) {
      setPicker(null);
      return;
    }
    const query = before.slice(atIdx + 1);
    // If the query already contains a space or @, we're past the mention
    if (/[\s]/.test(query) || query.includes('@')) {
      setPicker(null);
      return;
    }
    // Position below the textarea (viewport-relative — the dropdown is
    // position:fixed, so we must NOT add window.scrollY/scrollX or it ends
    // up off-screen once the user has scrolled). If there's no room below,
    // flip to render above the textarea: anchor from bottom so the picker
    // grows upward from just above the textarea — anchoring from top would
    // reserve max-height worth of space and leave a gap for short lists.
    const rect = ta.getBoundingClientRect();
    const dropdownMaxHeight = 240;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipAbove = spaceBelow < dropdownMaxHeight + 16 && rect.top > 64;
    setPicker({
      triggerStart: atIdx,
      query,
      left: rect.left,
      ...(flipAbove
        ? { bottom: window.innerHeight - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    });
  }, [value]);

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    onChange(e.target.value);
    // Defer picker update until after onChange propagates
    requestAnimationFrame(updatePicker);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (picker && filtered.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive((a) => (a + 1) % filtered.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((a) => (a - 1 + filtered.length) % filtered.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(filtered[active]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setPicker(null);
        return;
      }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onSubmit?.();
    }
  }

  function insertMention(m: TeamPickerMember) {
    if (!picker || !textareaRef.current) return;
    const ta = textareaRef.current;
    const caret = ta.selectionStart ?? 0;
    const before = value.slice(0, picker.triggerStart);
    const after = value.slice(caret);
    const inserted = `@${m.email} `;
    const next = before + inserted + after;
    onChange(next);
    setPicker(null);
    // Restore caret position after React updates the value
    const newCaret = before.length + inserted.length;
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(newCaret, newCaret);
    });
  }

  return (
    <>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onSelect={updatePicker}
        onBlur={() => setTimeout(() => setPicker(null), 150)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={clsx(
          'w-full text-sm bg-white border border-ink-200 rounded-md p-2 focus:outline-none focus:border-accent resize-y',
          className,
        )}
        style={{ minHeight }}
      />

      {picker && filtered.length > 0 && (
        <ul
          className="z-50 fixed w-[260px] max-h-[240px] overflow-y-auto rounded-lg border border-ink-200 bg-white shadow-soft py-1"
          style={{
            left: picker.left,
            ...(picker.top !== undefined ? { top: picker.top } : { bottom: picker.bottom }),
          }}
        >
          {filtered.map((m, i) => (
            <li key={m.email}>
              <button
                onMouseDown={(e) => {
                  // mousedown so it fires before textarea blur clears picker
                  e.preventDefault();
                  insertMention(m);
                }}
                onMouseEnter={() => setActive(i)}
                className={clsx(
                  'w-full text-left px-3 py-1.5 flex items-center gap-2.5 text-sm',
                  i === active ? 'bg-accent/10 text-accent-ink' : 'text-ink-800 hover:bg-ink-50',
                )}
              >
                <Avatar name={m.name} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{m.name}</div>
                  <div className="text-[11px] text-ink-500 truncate">
                    {m.role ? `${m.role} · ` : ''}
                    {m.email}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
});

function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <div className="h-6 w-6 shrink-0 rounded-full bg-accent/20 text-accent-ink text-[10px] font-semibold flex items-center justify-center">
      {initials}
    </div>
  );
}
