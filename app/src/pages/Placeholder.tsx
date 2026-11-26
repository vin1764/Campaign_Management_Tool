export function Placeholder({ title, what }: { title: string; what: string }) {
  return (
    <>
      <div className="page-head"><h2>{title}</h2></div>
      <div className="panel"><p className="hint" style={{ margin: 0 }}>{what}</p></div>
    </>
  );
}
