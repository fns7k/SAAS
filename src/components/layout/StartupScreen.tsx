export function StartupScreen({ message, error = false }: { message: string; error?: boolean }) {
  return <div className="cd-startup">
    <div className="cd-startup-card">
      <img src="/studios-circle.svg" alt="" width={54} height={54} />
      <strong>Circle Atendimento</strong>
      <p className="cd-startup-message" role={error ? 'alert' : 'status'}>{message}</p>
      {error ? <button className="cd-startup-retry" type="button" onClick={() => location.reload()}>Tentar novamente</button> :
        <div className="cd-startup-track" aria-hidden="true"><span /></div>}
    </div>
  </div>;
}
