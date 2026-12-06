import { useState } from 'react';
import { otherTeam } from '@draft/shared';
import type { Champion } from '../data/ddragon';
import { useRoom } from '../state/RoomProvider';
import { ConfirmDialog } from './ConfirmDialog';

const LABEL = { reserve: 'RESERVAR', ban: 'BAN', pick: 'PICK' } as const;

export function ActionBar({ pool }: { pool: Champion[] }) {
  const { step, myTurn, seat, selectedId, lockIn, skipReserve, randomSelect, voteReset, view } = useRoom();
  const [confirmReset, setConfirmReset] = useState(false);
  const isPlayer = seat === 'blue' || seat === 'red';
  const iVoted = isPlayer && view!.resetVotes[seat];
  const rivalSeated = isPlayer && view!.seats[otherTeam(seat)].taken;

  return (
    <div className={`controls controls--${myTurn ? step!.team : 'none'}`}>
      <div className="controls__group">
        <button
          className={`btn btn--main btn--${step?.type ?? 'done'}`}
          disabled={!myTurn || !selectedId}
          onClick={lockIn}
          title="Confirmar (Enter)"
        >
          {step ? LABEL[step.type] : 'DRAFT COMPLETO'}
        </button>
        {step?.type === 'reserve' && (
          <button className="btn" disabled={!myTurn} onClick={skipReserve} title="La reserva es opcional">
            NO RESERVAR
          </button>
        )}
        <button className="btn" disabled={!myTurn} onClick={() => randomSelect(pool)} title="Seleccionar un campeón aleatorio válido (R)">
          RANDOM
        </button>
      </div>
      <div className="controls__group">
        {isPlayer &&
          (iVoted ? (
            <button className="btn btn--ghost" onClick={() => voteReset(false)} title="Retirar tu propuesta de reinicio">
              CANCELAR RESET
            </button>
          ) : (
            <button
              className="btn btn--danger"
              disabled={view!.log.length === 0}
              onClick={() => setConfirmReset(true)}
              title="Reiniciar requiere el voto de ambos equipos"
            >
              RESET
            </button>
          ))}
      </div>
      {confirmReset && (
        <ConfirmDialog
          title={rivalSeated ? '¿Proponer reiniciar el draft?' : '¿Reiniciar el draft?'}
          message={
            rivalSeated
              ? 'El draft solo se reinicia si el otro equipo también acepta. Si rechaza o el draft avanza, la propuesta se cancela.'
              : 'Todavía no hay otro equipo en la sala, así que el draft se reinicia ahora.'
          }
          confirmLabel={rivalSeated ? 'Proponer reinicio' : 'Reiniciar'}
          onConfirm={() => {
            voteReset(true);
            setConfirmReset(false);
          }}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  );
}
