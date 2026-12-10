export default function ExecutiveDeclaredAnswers({ questions = [], answers = {} }) {
  if (!questions.length) {
    return <p className="rounded-lg bg-white p-3 text-sm text-amber-700">No saved questionnaire snapshot for this legacy order.</p>;
  }

  return (
    <div className="mt-4 space-y-2">
      {questions.map((question) => {
        const answer = answers[question.key];
        const selected = Array.isArray(answer) ? answer : [answer].filter(Boolean);
        const labels = question.options.filter((option) => selected.includes(option.key)).map((option) => option.label);
        return (
          <p key={question.key} className="rounded-lg bg-white p-3 text-sm text-gray-900">
            <span className="font-semibold text-gray-900">{question.title}:</span>{' '}
            <span className="text-gray-800">{labels.join(', ') || 'No saved answer'}</span>
          </p>
        );
      })}
    </div>
  );
}
