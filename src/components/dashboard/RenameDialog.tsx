import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { pilotInputClass } from './PilotForm';

interface RenameDialogProps {
  serial: string;
  current: string;
  /** An empty name restores the original one. */
  onSave: (name: string) => Promise<void> | void;
  onClose: () => void;
}

export function RenameDialog({ serial, current, onSave, onClose }: RenameDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(current);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    await onSave(name);
    onClose();
  };
  return (
    <Dialog title={t('equipment.rename')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="block text-xs text-gray-400">
          {t('equipment.name')} ({serial})
          <input type="text" value={name} autoFocus maxLength={100} onChange={(e) => setName(e.target.value)} className={`${pilotInputClass} mt-1`} />
        </label>
        <p className="text-xs text-gray-500">{t('equipment.renameNote')}</p>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
          <button type="submit" className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80">{t('pilots.save')}</button>
        </div>
      </form>
    </Dialog>
  );
}
