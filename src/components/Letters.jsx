import React from 'react';

export default function Letters() {
  return (
    <section className="section letters-section" id="letters" data-alias="manifesto">
      {/* Anchor bridges for backward compatibility */}
      <span id="about" style={{ position: 'absolute', top: 0, height: 0, opacity: 0, pointerEvents: 'none' }} />
      <span id="manifesto" style={{ position: 'absolute', top: 0, height: 0, opacity: 0, pointerEvents: 'none' }} />

      <div className="section__inner letters__inner">
        <span className="letters__label reveal-text">01 — LETTER</span>

        <article className="letter-card" tabIndex={0} aria-label="Letter from the Secretary General">
          <header className="letter-card__header">
            <div className="letter-card__avatar" aria-hidden="true">
              SG
            </div>
            <div className="letter-card__identity">
              <span className="letter-card__role">SECRETARY GENERAL</span>
              <h3 className="letter-card__author">Yiğit Karabiyık</h3>
            </div>
          </header>

          <div className="letter-card__body">
            <p className="letter-card__salutation">Esteemed Participants,</p>
            <p className="letter-card__p">
              My name is Yiğit Karabiyık, and as your Secretary General, it is my honour to welcome you all to MUNTAL27.
            </p>
            <p className="letter-card__p">
              A conference like this is built by many hands. Long before the first gavel falls, there are study guides to write, rooms to prepare and a hundred small problems to solve, most of which nobody ever hears about. I want to begin by thanking everyone who has given their time and effort to bring us here, from the academic and organisation teams to the chairs, admins, press and advisors. Whatever your role may be, this conference would not be the same without you.
            </p>
            <p className="letter-card__p">
              Over the next three days, you will debate difficult questions and represent allocations whose views may be far from your own. Represent them faithfully, respect the rules of procedure, and listen as well as you speak. Some of the best work at any conference happens when people who disagreed all morning sit down together and start writing.
            </p>
            <p className="letter-card__p">
              For some of you, this will be your first conference, and for others it will be one of many. If you are new, raise your placard early, because the first speech is always the hardest. If you are experienced, make room for those who are just starting out. We all learned this from someone.
            </p>
            <p className="letter-card__p">
              I hope you leave MUNTAL27 with new friends, good memories, and at least one opinion you didn&apos;t arrive with. From here on, the conference belongs to all of you.
            </p>
            <p className="letter-card__p">
              I wish you a successful and memorable three days.
            </p>
          </div>

          <footer className="letter-card__footer">
            <span className="letter-card__rule" aria-hidden="true" />
            <div className="letter-card__closing">Yours sincerely,</div>
            <div className="letter-card__signatory-name">Yiğit Karabiyık</div>
            <div className="letter-card__signatory-role">Secretary General</div>
          </footer>
        </article>
      </div>
    </section>
  );
}
