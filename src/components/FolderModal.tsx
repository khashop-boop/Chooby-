import React, { useEffect, useState } from 'react';
import { createCategory, updateCategory } from '../lib/firestoreService';
import { FOLDER_COLORS, type Category } from '../types/models';
import { Modal } from './Modal';

interface FolderModalProps {
  open: boolean;
  onClose: () => void;
  ownerId: string;
  actorEmail: string;
  editingCategory?: Category | null;
  onCreated?: (categoryId: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function FolderModal({
  open,
  onClose,
  ownerId,
  actorEmail,
  editingCategory,
  onCreated,
  onNotify,
}: FolderModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(FOLDER_COLORS[0].hex);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingCategory) {
      setName(editingCategory.name);
      setDescription(editingCategory.description || '');
      setColor(editingCategory.color || FOLDER_COLORS[0].hex);
    } else {
      setName('');
      setDescription('');
      setColor(FOLDER_COLORS[0].hex);
    }
  }, [open, editingCategory]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Folder name is required.');
      return;
    }
    setSaving(true);
    try {
      if (editingCategory) {
        await updateCategory(ownerId, actorEmail, editingCategory.id, {
          name,
          description,
          color,
        });
        onNotify(`Updated folder "${name.trim()}"`);
      } else {
        const newId = await createCategory(ownerId, actorEmail, {
          name,
          description,
          color,
        });
        onNotify(`Created folder "${name.trim()}"`);
        onCreated?.(newId);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save folder.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingCategory ? 'Edit Folder' : 'Create Category Folder'}
      subtitle="Group customers by what you shop for (e.g. Furniture, Fabrics, Perfumes)."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#52615B] mb-1">Folder Name *</label>
          <input
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Furniture, Fabrics, Electronics"
            className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#52615B] mb-1">
            Description (optional)
          </label>
          <input
            type="text"
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short note about items bought in this folder..."
            className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#52615B] mb-2">Folder Color</label>
          <div className="flex flex-wrap gap-2">
            {FOLDER_COLORS.map((c) => {
              const selected = color.toLowerCase() === c.hex.toLowerCase();
              return (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setColor(c.hex)}
                  title={c.label}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    selected ? 'ring-2 ring-offset-2 ring-[#14201C] scale-110' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  aria-label={`Select ${c.label} color`}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E2E6E3]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : editingCategory ? 'Save Folder' : 'Create Folder'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
