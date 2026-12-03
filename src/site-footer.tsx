const footerGroups = [
  {
    "name": "Benchmarks",
    "links": [
      [
        "#overview",
        "Overview"
      ],
      [
        "?view=comparison#section-heading",
        "Compare loggers"
      ],
      [
        "?view=regression#section-heading",
        "Run history"
      ]
    ]
  },
  {
    "name": "Evidence",
    "links": [
      [
        "methodology.html",
        "Methodology"
      ],
      [
        "results.html",
        "Published results"
      ],
      [
        "benchmarks/latest.json",
        "Latest raw report"
      ]
    ]
  },
  {
    "name": "Project",
    "links": [
      [
        "https://tracernest.info/",
        "TracerNest website"
      ],
      [
        "https://github.com/ankit-kumar-khandelwal/tracernest-benchmark",
        "Source on GitHub"
      ],
      [
        "https://www.npmjs.com/package/tracernest-logger",
        "npm package"
      ]
    ]
  }
] as const;

export function SiteFooter({base}: {base: string}) {
  return <footer className="site-footer">
    <div className="footer-inner">
      <div className="footer-intro">
        <a className="footer-home" href={base}><img src={base + 'brand/tracernest.svg'} width="28" height="28" alt="" />TracerNest Benchmarks</a>
        <p>The TracerNest project maintains this benchmark site to support <a href="https://www.npmjs.com/package/tracernest-logger">tracernest-logger</a> and the <a href="https://tracernest.info/">official TracerNest website</a>.</p>
      </div>
      <nav className="footer-links" aria-label="Footer navigation">
        {footerGroups.map(group => <div key={group.name}>
          <h2>{group.name}</h2>
          <ul>{group.links.map(([url, label]) => <li key={url}><a href={url.startsWith('https://') ? url : base + url}>{label}</a></li>)}</ul>
        </div>)}
      </nav>
    </div>
  </footer>;
}
