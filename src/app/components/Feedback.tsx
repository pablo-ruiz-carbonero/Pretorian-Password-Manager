interface FeedbackProps {
  error: string;
  notice: string;
}

export function Feedback({ error, notice }: FeedbackProps) {
  if (!error && !notice) return null;

  return (
    <div
      className={error ? "feedback error-feedback" : "feedback notice-feedback"}
      role={error ? "alert" : "status"}
    >
      <span>{error || notice}</span>
    </div>
  );
}
