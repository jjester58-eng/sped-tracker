import Link from "next/link";
export const metadata = { title: "About" };
export default function AboutPage() {
  return <main className="marketing-page interior-page">
    <section className="interior-hero"><p className="marketing-eyebrow">ABOUT ELEVATED</p><h1>Built by educators.<br/><em>Focused on what matters.</em></h1><p>Schools do important work across many teams and systems. ElevatEd is being built to make that work feel more connected, more useful, and more focused on students.</p></section>
    <section className="story-panel"><div><p className="marketing-eyebrow">OUR MISSION</p><h2>Give educators better tools, clearer information, and more time to focus on students.</h2></div><p>We connect the systems schools depend on—from student planning and scheduling to individualized support—so educators can make informed decisions and help every student move forward.</p></section>
    <section className="story-panel vision-panel"><div><p className="marketing-eyebrow">OUR VISION</p><h2>A school environment where information works together.</h2></div><p>We envision schools where educators work smarter, teams have a shared understanding of student needs, and every student has a clearer path to success.</p></section>
    <section className="marketing-cta compact-cta"><h2>Let's make school work<br/><em>work better.</em></h2><p>Interested in seeing ElevatEd in your district?</p><div className="marketing-actions" style={{justifyContent:"center"}}><Link className="marketing-button primary" href="/demo">Explore the demo ↗</Link><a className="marketing-button secondary" href="mailto:mrcoachjester@gmail.com?subject=ElevatEd%20District%20Demo%20Request">Request a demo</a></div><p className="contact-note">mrcoachjester@gmail.com</p></section>
  </main>;
}
