import { LocalAiControls } from '../../components/LocalAiControls.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { useLocalAiTask } from '../../lib/localAiTask.ts';

/** Backup for headline sentiment when Gemini has no requests left today. */
export function LocalNewsSection() {
  const task = useLocalAiTask(`${API_BASE_URL}/ai/local-news`, ['ai', 'local-news']);
  if (!task.state) return null;
  const { pending } = task.state;
  return (
    <Panel title={<h2 className="text-base font-semibold text-ink">Noticias con IA local</h2>}>
      <div className="space-y-3 text-sm text-ink-secondary">
        <p>
          Gemini clasifica los titulares cada hora. Usa este respaldo si se acabó su cuota: corre en tu computadora y
          clasifica hasta 120 titulares, los más recientes primero.
        </p>
        <p>{pending === 0 ? 'No hay titulares pendientes.' : pending === 1 ? 'Hay 1 titular pendiente.' : `Hay ${pending} titulares pendientes.`}</p>
        <LocalAiControls task={task} label="Clasificar titulares" againLabel="Clasificar más titulares" />
      </div>
    </Panel>
  );
}
