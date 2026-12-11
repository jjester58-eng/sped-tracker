import Link from "next/link";

const demoRequest = "mailto:mrcoachjester@gmail.com?subject=ElevatEd%20District%20Demo%20Request";

const modules = [
  { number: "01", title: "Students", label: "STUDENT INFORMATION", description: "Keep student records, course history, progress, and planning information connected in one place.", href: "/products/students", tone: "lavender" },
  { number: "02", title: "Scheduling", label: "SCHOOL-WIDE PLANNING", description: "Bring course requests, staffing, sections, campus needs, and master scheduling into a coordinated workflow.", href: "/products/scheduling", tone: "sage" },
  { number: "03", title: "Inclusion", label: "INDIVIDUALIZED SUPPORT", description: "Help teams coordinate services, accommodations, IEP goals, and the supports students need to move forward.", href: "/products/inclusion", tone: "blue" },
];

export default function HomePage() {
  return (
    <main className="marketing-page">
      <section className="marketing-hero">
        <div className="marketing-hero-inner">
          <p className="marketing-eyebrow">BUILT FOR THE PEOPLE BEHIND EVERY STUDENT</p>
          <h1>Everything connected.<br /><em>Every student moving forward.</em></h1>
          <p className="marketing-lede">The school operations platform that brings student information, scheduling, and individualized support together—so educators can spend less time chasing information and more time helping students succeed.</p>
          <div className="marketing-actions"><Link className="marketing-button primary" href="/demo">Explore the demo <span aria-hidden="true">↗</span></Link><a className="marketing-button secondary" href={demoRequest}>Request a district demo</a></div>
          <div className="marketing-proof"><span className="proof-dot" /> Designed around the way schools actually work</div>
          <div className="hero-art" aria-hidden="true"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-core"><img className="art-core-logo" src="/elevated-mark.svg" alt="ElevatEd logo" /><strong>ElevatEd</strong><small>ONE CONNECTED PLATFORM</small></div><div className="art-node node-students"><b>01</b><span>Students</span></div><div className="art-node node-scheduling"><b>02</b><span>Scheduling</span></div><div className="art-node node-inclusion"><b>03</b><span>Inclusion</span></div></div>
        </div>
      </section>
      <section className="marketing-section modules-section" id="platform">
        <div className="marketing-section-heading"><p className="marketing-eyebrow">ONE PLATFORM. CONNECTED WORKFLOWS.</p><h2>Three ways to move<br /><em>your school forward.</em></h2><p>Start with the tools your district needs today. Add capabilities as your needs grow.</p></div>
        <div className="module-grid">{modules.map((item) => <Link href={item.href} className={`module-card module-${item.tone}`} key={item.number}><div className="module-card-top"><span>{item.number}</span><span aria-hidden="true">↗</span></div><p>{item.label}</p><h3>{item.title}</h3><div className="module-rule" /><p className="module-description">{item.description}</p><span className="module-link">Explore {item.title.toLowerCase()} <b aria-hidden="true">→</b></span></Link>)}</div>
      </section>
      <section className="connected-band"><div><p className="marketing-eyebrow">BUILT TO WORK TOGETHER</p><h2>Less disconnected data.<br /><em>More meaningful decisions.</em></h2></div><p>When student planning, schedules, and support information work together, teams get a clearer picture—and students get a stronger path forward.</p></section>
      <section className="marketing-section how-section"><div className="marketing-section-heading"><p className="marketing-eyebrow">A BETTER WAY TO WORK</p><h2>Designed around <em>your district.</em></h2></div><div className="value-grid"><article><span>01</span><h3>One connected experience</h3><p>Move between enabled tools without juggling separate systems and logins.</p></article><article><span>02</span><h3>Built for real school teams</h3><p>Workflows reflect the day-to-day needs of administrators, counselors, teachers, and support staff.</p></article><article><span>03</span><h3>Flexible as you grow</h3><p>Districts can enable the modules that fit their needs and expand over time.</p></article></div></section>
      <section className="marketing-cta"><p className="marketing-eyebrow">LET'S MOVE FORWARD</p><h2>Give your team a clearer<br /><em>way forward.</em></h2><p>See how ElevatEd can bring the work of your school together.</p><div className="marketing-actions" style={{justifyContent:"center"}}><Link className="marketing-button primary" href="/demo">Explore the demo <span aria-hidden="true">↗</span></Link><a className="marketing-button secondary" href={demoRequest}>Request a demo</a></div><p className="contact-note">Questions? Email <a href="mailto:mrcoachjester@gmail.com">mrcoachjester@gmail.com</a></p></section>
      <footer className="marketing-footer"><Link href="/" className="footer-brand"><img src="/elevated-mark.svg" alt="" aria-hidden="true" /> ElevatEd</Link><span>Everything connected. Every student moving forward.</span><div><Link href="/about">About</Link><Link href="/demo">Demo</Link><Link href="/login">Login</Link><a href={demoRequest}>Request a demo</a></div></footer>
    </main>
  );
}
