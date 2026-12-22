import React from 'react';
import { formatTaskbarClockEs, getProgressBarColor } from '../engine/usageEngine';
import type { UsageSnapshot } from '../types/usage';

interface TaskbarWidgetProps {
  snapshot: UsageSnapshot;
  showTaskbarChrome: boolean;
  widgetVisible: boolean;
  popoverOpen: boolean;
  currentTime: Date;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onTogglePin: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onTrayChevronClick: (e: React.MouseEvent) => void;
}

export function TaskbarWidget({
  snapshot,
  showTaskbarChrome,
  widgetVisible,
  popoverOpen,
  currentTime,
  onMouseEnter,
  onMouseLeave,
  onTogglePin,
  onContextMenu,
  onTrayChevronClick,
}: TaskbarWidgetProps) {
  const bar5hColor = getProgressBarColor(snapshot.fiveHourRemainingPct);
  const bar7dColor = getProgressBarColor(snapshot.sevenDayRemainingPct);
  const clock = formatTaskbarClockEs(currentTime);

  const miniBar = widgetVisible ? (
    <button
      type="button"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={onTogglePin}
      onContextMenu={onContextMenu}
      aria-expanded={popoverOpen}
      aria-label={`Cuota de Gemini: ${snapshot.fiveHourRemainingPct}% en 5 horas, ${snapshot.sevenDayRemainingPct}% en 7 días`}
      className={`font-win group relative flex h-[48px] w-[190px] shrink-0 cursor-pointer flex-col justify-center gap-[5px] px-[8px] text-left outline-none transition-colors duration-150 focus-visible:ring-1 focus-visible:ring-[#42C867]/60 ${
        popoverOpen ? 'bg-white/[0.06]' : 'hover:bg-white/[0.05]'
      }`}
    >
      {/* Fila 1: Rombo de alerta + 5 horas + porcentaje + barra verde 3px */}
      <div className="flex w-full flex-col gap-[2px]">
        <div className="flex w-full items-center justify-between text-[12px] leading-[1.05]">
          <span className="flex items-center">
            <span className="mr-[7px] inline-flex w-[6px] shrink-0 items-center justify-center">
              {snapshot.showAlertDiamond ? (
                <span
                  aria-label="Alerta de ritmo rápido"
                  className="block h-[5px] w-[5px] rotate-45"
                  style={{ backgroundColor: '#E05A47' }}
                />
              ) : null}
            </span>
            <span className="text-[#EAEAEA]">5 horas</span>
          </span>
          <span className="text-[#EAEAEA] tabular-nums">
            {snapshot.fiveHourRemainingPct}%
          </span>
        </div>
        <div className="h-[2.5px] w-full overflow-hidden bg-[#3A3A3A]">
          <div
            className="win-bar-fill h-full w-full"
            style={{
              backgroundColor: bar5hColor,
              transform: `scaleX(${Math.max(0, Math.min(1, snapshot.fiveHourRemainingPct / 100))})`,
            }}
          />
        </div>
      </div>

      {/* Fila 2: Alineado con "5 horas" + 7 días + porcentaje + barra verde 3px */}
      <div className="flex w-full flex-col gap-[2px]">
        <div className="flex w-full items-center justify-between text-[12px] leading-[1.05]">
          <span className="flex items-center">
            <span className="mr-[7px] inline-block w-[6px] shrink-0" aria-hidden="true" />
            <span className="text-[#EAEAEA]">7 días</span>
          </span>
          <span className="text-[#EAEAEA] tabular-nums">
            {snapshot.sevenDayRemainingPct}%
          </span>
        </div>
        <div className="h-[2.5px] w-full overflow-hidden bg-[#3A3A3A]">
          <div
            className="win-bar-fill h-full w-full"
            style={{
              backgroundColor: bar7dColor,
              transform: `scaleX(${Math.max(0, Math.min(1, snapshot.sevenDayRemainingPct / 100))})`,
            }}
          />
        </div>
      </div>
    </button>
  ) : null;

  if (!showTaskbarChrome) {
    return (
      <div className="inline-flex h-[48px] items-center rounded-[4px] border border-[#2f2f2f] bg-[#1E1E1E] px-1">
        {miniBar ?? (
          <button
            type="button"
            onClick={onTrayChevronClick}
            className="px-3 text-[12px] text-[#A0A0A0] hover:text-[#EAEAEA]"
          >
            Widget oculto · mostrar
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="font-win flex h-[48px] w-full items-center justify-end border-t border-[#323232] bg-[#1E1E1E] pr-[12px]">
      <div className="flex items-center">
        {/* Mini-barra de cuota Gemini acoplada a la izquierda del área de bandeja */}
        {miniBar}

        {/* Separador sutil cuando el widget está presente */}
        {widgetVisible && <div className="w-[8px]" aria-hidden="true" />}

        {/* Área simulada de bandeja del sistema de Windows 11 (opcional) */}
        <button
          type="button"
          onClick={onTrayChevronClick}
          onContextMenu={onContextMenu}
          title="Menú de bandeja de Windows 11"
          aria-label="Abrir menú contextual de bandeja"
          className="flex h-[36px] w-[28px] cursor-pointer items-center justify-center rounded-[4px] text-[#EAEAEA] transition-colors hover:bg-white/[0.08]"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2.5 7.5L6 4L9.5 7.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {/* Íconos de red y volumen estilo Windows 11 */}
        <div
          className="mx-[4px] flex h-[36px] items-center gap-[9px] rounded-[4px] px-[8px] text-[#EAEAEA]"
          aria-hidden="true"
        >
          {/* Wi-Fi */}
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path
              d="M1.8 6.1C5.2 3 10.8 3 14.2 6.1"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <path
              d="M4.3 8.8C6.4 6.9 9.6 6.9 11.7 8.8"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <path
              d="M6.6 11.3C7.4 10.6 8.6 10.6 9.4 11.3"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <circle cx="8" cy="13.2" r="0.95" fill="currentColor" />
          </svg>
          {/* Volumen */}
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path
              d="M2.5 6.3H5.1L8.4 3.4V12.6L5.1 9.7H2.5V6.3Z"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
            <path
              d="M10.7 5.8C11.7 7 11.7 9 10.7 10.2"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
            <path
              d="M12.6 4C14.3 6.2 14.3 9.8 12.6 12"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Reloj doble línea español */}
        <div
          className="ml-[2px] flex h-[36px] min-w-[82px] flex-col items-end justify-center rounded-[4px] px-[6px] text-[12px] leading-[1.2] text-[#EAEAEA] tabular-nums"
          aria-hidden="true"
        >
          <span className="whitespace-nowrap">{clock.time}</span>
          <span className="whitespace-nowrap">{clock.date}</span>
        </div>
      </div>
    </div>
  );
}
