const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// Use only the source's own cover. Keep text baselines stable if the image is absent or blocked.
export default function ReportHeadline({ story, showPublisher = true, grouped = false, section }) {
  const { title, publisher, image, via, at } = story;
  const initials = publisher
    .split(/[\s.]+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <>
      <span className="mr-cover" aria-hidden="true">
        {initials}
        {image && /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::443)?\//i.test(image) && (
          <img
            key={image}
            src={image}
            alt=""
            loading={section ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.hidden = true;
            }}
          />
        )}
      </span>
      <span>
        {section && <span className="mr-category">{section}</span>}
        {title}
        <small>
          {showPublisher && (
            <>
              {publisher}
              {grouped && story.items.length > 1 && " + " + (story.items.length - 1) + " sources"}
            </>
          )}
          <time dateTime={at} title={at}>
            {via === "GDELT" ? "Indexed" : "Published"} {date.format(new Date(at))} · {at.slice(11, 16)} UTC
          </time>
          {grouped && section && <span className="fs-window">View price window →</span>}
        </small>
      </span>
    </>
  );
}
