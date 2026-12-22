import { useEffect, useRef } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Pin,
  PinOff,
  Power,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';

interface TrayContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  popoverPinned: boolean;
  widgetVisible: boolean;
  debugDrawerOpen: boolean;
  autoStartWindows: boolean;
  onClose: () => void;
  onForceRefresh: () => void;
  onTogglePin: () => void;
  onToggleDebugDrawer: () => void;
  onToggleWidgetVisible: () => void;
  onToggleAutoStart: () => void;
  onResetReference: () => void;
  onQuitPreview: () => void;
}

export function TrayContextMenu({
  open,
  x,
  y,
  popoverPinned,
  widgetVisible,
  debugDrawerOpen,
  autoStartWindows,
  onClose,
  onForceRefresh,
  onTogglePin,
  onToggleDebugDrawer,
  onToggleWidgetVisible,
  onToggleAutoStart,
  onResetReference,
  onQuitPreview,
}: TrayContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const menuWidth = 246;
  const menuHeight = 290;
  const clampedLeft = Math.max(12, Math.min(x, window.innerWidth - menuWidth - 12));
  const clampedTop = Math.max(12, Math.min(y - menuHeight, window.innerHeight - menuHeight - 16));

  const itemClass =
    'flex w-full cursor-pointer items-center justify-between gap-3 rounded-[5px] px-2.5 py-[7px] text-left text-[12.5px] text-[#EAEAEA] transition-colors hover:bg-white/[0.08]';

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: clampedLeft, top: clampedTop }}
      className="font-win popover-shadow fixed z-50 w-[246px] rounded-[8px] border border-[#3a3a3a] bg-[#242424] p-1.5"
    >
      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => {
          onForceRefresh();
          onClose();
        }}
      >
        <span className="flex items-center gap-2.5">
          <RefreshCw className="h-3.5 w-3.5 text-[#a0a0a0]" />
          Forzar actualización
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => {
          onTogglePin();
          onClose();
        }}
      >
        <span className="flex items-center gap-2.5">
          {popoverPinned ? (
            <PinOff className="h-3.5 w-3.5 text-[#a0a0a0]" />
          ) : (
            <Pin className="h-3.5 w-3.5 text-[#a0a0a0]" />
          )}
          {popoverPinned ? 'Desfijar panel hover' : 'Fijar panel flotante'}
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => {
          onToggleDebugDrawer();
          onClose();
        }}
      >
        <span className="flex items-center gap-2.5">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#a0a0a0]" />
          {debugDrawerOpen ? 'Ocultar panel de pruebas' : 'Mostrar panel de pruebas'}
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => {
          onToggleWidgetVisible();
          onClose();
        }}
      >
        <span className="flex items-center gap-2.5">
          {widgetVisible ? (
            <EyeOff className="h-3.5 w-3.5 text-[#a0a0a0]" />
          ) : (
            <Eye className="h-3.5 w-3.5 text-[#a0a0a0]" />
          )}
          {widgetVisible ? 'Ocultar widget' : 'Mostrar widget'}
        </span>
      </button>

      <div className="my-1 border-t border-[#343434]" />

      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={autoStartWindows}
        className={itemClass}
        onClick={() => {
          onToggleAutoStart();
          onClose();
        }}
      >
        <span className="flex items-center gap-2.5">
          <span className="flex h-3.5 w-3.5 items-center justify-center">
            {autoStartWindows && <Check className="h-3.5 w-3.5 text-[#42c867]" />}
          </span>
          Inicio automático con Windows
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => {
          onResetReference();
          onClose();
        }}
      >
        <span className="flex items-center gap-2.5">
          <RotateCcw className="h-3.5 w-3.5 text-[#a0a0a0]" />
          Restaurar referencia (94% / 45%)
        </span>
      </button>

      <div className="my-1 border-t border-[#343434]" />

      <button
        type="button"
        role="menuitem"
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-[5px] px-2.5 py-[7px] text-left text-[12.5px] text-[#f08b7d] transition-colors hover:bg-[#e05a47]/15"
        onClick={() => {
          onQuitPreview();
          onClose();
        }}
      >
        <Power className="h-3.5 w-3.5" />
        Salir
      </button>
    </div>
  );
}
