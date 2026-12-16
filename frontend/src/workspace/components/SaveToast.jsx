/** The note after a save, with a link to My findings when it isn't showing. */
export default function SaveToast({ title: note, onOpen }) {
  const { title, warning } = typeof note === "string" ? { title: note } : note;
  return (
    <div className={warning ? "save-toast notebook-warning" : "save-toast"} role={warning ? "alert" : "status"}>
      <span>{warning ? `${warning} Open My findings for recovery.` : `Saved “${title}” to My findings.`}</span>
      {onOpen && (
        <button type="button" className="btn btn-link" onClick={onOpen}>Open</button>
      )}
    </div>
  );
}
