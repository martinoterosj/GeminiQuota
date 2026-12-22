import { getProgressBarColor } from '../engine/usageEngine';
import type { UsageSnapshot } from '../types/usage';

interface UsagePopoverProps {
  snapshot: UsageSnapshot;
  secondsSinceSuccess: number;
  reset5hFormatted: string;
  reset7dFormatted: string;
  fullResetExpiresFormatted: string;
  isPinned: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function UsagePopover({
  snapshot,
  secondsSinceSuccess,
  reset5hFormatted,
  reset7dFormatted,
  fullResetExpiresFormatted,
  isPinned,
  onMouseEnter,
  onMouseLeave,
}: UsagePopoverProps) {
  const bar5hColor = getProgressBarColor(snapshot.fiveHourRemainingPct);
  const bar7dColor = getProgressBarColor(snapshot.sevenDayRemainingPct);

  const footerText = snapshot.isOfflineCached
    ? `Sin conexión · caché hace ${secondsSinceSuccess} s`
    : `Último éxito hace ${secondsSinceSuccess} s`;

  return (
    <div
      role="dialog"
      aria-label="Panel de cuota de Gemini"
      data-pinned={isPinned ? 'true' : 'false'}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="font-win win-popover-enter popover-shadow w-[348px] max-w-[calc(100vw-24px)] select-none rounded-[8px] border border-[#333333] bg-[#1F1F1F] px-[19px] pt-[17px] pb-[14px] text-[#EAEAEA]"
    >
      {/* 1. Título y subtítulo */}
      <div className="mb-[18px]">
        <h2 className="text-[16.5px] font-semibold leading-[1.25] tracking-[-0.01em] text-[#F2F2F2]">
          {snapshot.accountName}
        </h2>
        <p className="mt-[2px] text-[12px] font-normal leading-tight text-[#A0A0A0]">
          Restante
        </p>
      </div>

      {/* 2. Bloque "5 horas" */}
      <div className="mb-[18px]">
        <div className="mb-[6px] flex items-baseline justify-between">
          <span className="text-[13px] font-semibold text-[#EAEAEA]">5 horas</span>
          <span className="text-[24px] font-semibold leading-none tracking-[-0.02em] text-[#F2F2F2] tabular-nums">
            {snapshot.fiveHourRemainingPct}%
          </span>
        </div>
        <div className="h-[4px] w-full overflow-hidden rounded-[1px] bg-[#3A3A3A]">
          <div
            className="win-bar-fill h-full w-full"
            style={{
              backgroundColor: bar5hColor,
              transform: `scaleX(${Math.max(0, Math.min(1, snapshot.fiveHourRemainingPct / 100))})`,
            }}
          />
        </div>
        <p className="mt-[6px] text-[11.5px] leading-snug text-[#A0A0A0] tabular-nums">
          Se restablece: {reset5hFormatted}
        </p>
      </div>

      {/* 3. Bloque "7 días" */}
      <div className="mb-[15px]">
        <div className="mb-[6px] flex items-baseline justify-between">
          <span className="text-[13px] font-semibold text-[#EAEAEA]">7 días</span>
          <span className="text-[24px] font-semibold leading-none tracking-[-0.02em] text-[#F2F2F2] tabular-nums">
            {snapshot.sevenDayRemainingPct}%
          </span>
        </div>
        <div className="h-[4px] w-full overflow-hidden rounded-[1px] bg-[#3A3A3A]">
          <div
            className="win-bar-fill h-full w-full"
            style={{
              backgroundColor: bar7dColor,
              transform: `scaleX(${Math.max(0, Math.min(1, snapshot.sevenDayRemainingPct / 100))})`,
            }}
          />
        </div>
        <p className="mt-[6px] text-[11.5px] leading-snug text-[#A0A0A0] tabular-nums">
          Se restablece: {reset7dFormatted}
        </p>
      </div>

      {/* 4. Línea de estado: Restablecimiento completo */}
      <p className="mb-[14px] text-[11.5px] leading-snug text-[#B2B2B2] tabular-nums">
        Restablecimiento completo: {snapshot.fullResetCount} (vence {fullResetExpiresFormatted})
      </p>

      {/* 5. Caja interna más oscura (#161616) */}
      <div className="rounded-[4px] bg-[#161616] px-[14px] py-[13px]">
        <p className="text-[13.5px] font-semibold leading-snug text-[#F0F0F0]">
          Ritmo de uso: {snapshot.pace}
        </p>
        <p className="mt-[10px] text-[11.5px] leading-tight text-[#969696]">
          Predicción de uso
        </p>
        <p className="mt-[3px] text-[12.5px] leading-[1.42] text-[#E6E6E6]">
          {snapshot.predictionHeadline}
        </p>
      </div>

      {/* 6. Separador fino (#2D2D2D) y pie en vivo */}
      <div className="mt-[16px] border-t border-[#2D2D2D] pt-[11px]">
        <p className="text-[11.5px] leading-none text-[#A0A0A0] tabular-nums">
          {footerText}
        </p>
      </div>
    </div>
  );
}
