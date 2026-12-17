import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAvailablePhones } from '../api/phones';
import PhoneCatalogImage from '../components/PhoneCatalogImage';
import { stockLabel } from '../utils/stockStatus';

const FEATURED_PHONE_LIMIT = 3;

function formatRupees(amount) {
  return `₹${Number(amount).toLocaleString('en-IN')}`;
}

function getStartingPrice(product) {
  const prices = (product.variants || [])
    .flatMap((variant) => variant.offers || [])
    .map((offer) => Number(offer.price))
    .filter((price) => Number.isFinite(price) && price > 0);

  return prices.length ? Math.min(...prices) : null;
}

function ArrowIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="ph-proof-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="m4.5 10.2 3.4 3.3 7.6-7.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const HERO_PHONE_FRAMES = {
  rear: [
    '/phoneify-hero/rear-frame-1.png',
    '/phoneify-hero/rear-frame-2.png',
    '/phoneify-hero/rear-frame-3.png',
  ],
  front: [
    '/phoneify-hero/front-frame-1.png',
    '/phoneify-hero/front-frame-2.png',
    '/phoneify-hero/front-frame-3.png',
  ],
};

function HeroPhoneFrames({ side }) {
  const frames = HERO_PHONE_FRAMES[side];
  const [loadedFrames, setLoadedFrames] = useState(0);
  const sequenceReady = loadedFrames === frames.length;

  return (
    <div className={`ph-device-frames ph-device-frames--${side}${sequenceReady ? ' is-ready' : ''}`}>
      {frames.map((src, index) => (
        <img
          key={src}
          className={`ph-device-frame ph-device-frame--${index + 1}`}
          src={src}
          alt=""
          aria-hidden="true"
          loading={index === 0 ? 'eager' : 'lazy'}
          fetchPriority={index === 0 && side === 'front' ? 'high' : 'auto'}
          decoding="async"
          draggable="false"
          onLoad={() => setLoadedFrames((loaded) => Math.min(frames.length, loaded + 1))}
        />
      ))}
    </div>
  );
}

function PhoneCard({ phone, index }) {
  const storageOptions = [...new Set((phone.variants || []).map((variant) => variant.storageLabel).filter(Boolean))];
  const startingPrice = getStartingPrice(phone);
  const catalogLink = `/buy?model=${encodeURIComponent(phone.model)}`;

  return (
    <article className="ph-product-card ph-reveal" data-reveal style={{ '--reveal-delay': `${index * 90}ms` }}>
      <Link to={catalogLink} className="ph-product-image" aria-label={`Explore ${phone.model} in the phone catalog`}>
        <span className={`ph-stock-pill ${phone.isAvailable ? 'is-available' : 'is-unavailable'}`}>
          <span className="ph-stock-dot" />
          {stockLabel(phone.availableUnits)}
        </span>
        <PhoneCatalogImage
          model={phone.model}
          coverImage={phone.image}
          label={phone.model}
          width={720}
          className="ph-product-phone"
        />
        <span className="ph-image-caption">Pre-owned · Admin-listed</span>
      </Link>

      <div className="ph-product-copy">
        <div>
          <p className="ph-product-kicker">PHONEIFY STOREFRONT</p>
          <h3>{phone.model}</h3>
          <p className="ph-product-meta">
            {storageOptions.length ? storageOptions.slice(0, 3).join('  ·  ') : 'Storage options in catalog'}
          </p>
        </div>
        <div className="ph-product-footer">
          <div>
            <span className="ph-price-label">{startingPrice ? 'Starting at' : 'Check listing prices'}</span>
            <strong>{startingPrice ? formatRupees(startingPrice) : 'View catalog'}</strong>
          </div>
          <Link to={catalogLink} className="ph-round-link" aria-label={`View ${phone.model} listings`}>
            <ArrowIcon />
          </Link>
        </div>
        <p className="ph-product-note">Compare condition and unit details before choosing.</p>
      </div>
    </article>
  );
}

function StepCard({ number, eyebrow, title, children, to, linkLabel, delay }) {
  return (
    <article className="ph-step-card ph-reveal" data-reveal style={{ '--reveal-delay': `${delay}ms` }}>
      <div className="ph-step-topline">
        <span className="ph-step-number">{number}</span>
        <span className="ph-step-eyebrow">{eyebrow}</span>
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
      <Link to={to} className="ph-text-link">
        {linkLabel}<ArrowIcon />
      </Link>
    </article>
  );
}

export default function HomePage() {
  const homeRef = useRef(null);
  const heroStoryRef = useRef(null);
  const [featuredPhones, setFeaturedPhones] = useState([]);
  const [featuredPhonesLoading, setFeaturedPhonesLoading] = useState(true);
  const [featuredPhonesFailed, setFeaturedPhonesFailed] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadFeaturedPhones() {
      try {
        const data = await getAvailablePhones();
        const products = Array.isArray(data.products) ? data.products : [];
        const featured = [...products]
          .sort((left, right) => Number(right.isAvailable) - Number(left.isAvailable))
          .slice(0, FEATURED_PHONE_LIMIT);

        if (isMounted) setFeaturedPhones(featured);
      } catch (error) {
        if (isMounted) setFeaturedPhonesFailed(true);
        console.error('Failed to load featured phones:', error);
      } finally {
        if (isMounted) setFeaturedPhonesLoading(false);
      }
    }

    loadFeaturedPhones();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const root = homeRef.current;
    if (!root) return undefined;

    const revealItems = root.querySelectorAll('[data-reveal]');
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || !('IntersectionObserver' in window)) {
      revealItems.forEach((item) => item.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        currentObserver.unobserve(entry.target);
      });
    }, { threshold: 0.14, rootMargin: '0px 0px -5% 0px' });

    revealItems.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [featuredPhones.length, featuredPhonesLoading]);

  useEffect(() => {
    const story = heroStoryRef.current;
    const hero = story?.querySelector('.ph-hero');
    const art = story?.querySelector('.ph-hero-art');
    const frontPhone = story?.querySelector('.ph-device--front');
    const rearPhone = story?.querySelector('.ph-device--rear');
    const progressBar = story?.querySelector('.ph-story-progress span');
    if (!story || !hero || !art || !frontPhone || !rearPhone || !progressBar) return undefined;

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const wideScreen = window.matchMedia('(min-width: 761px)');
    let frameId = 0;

    const clearScrollMotion = () => {
      frontPhone.style.removeProperty('transform');
      art.style.removeProperty('opacity');
      art.style.removeProperty('transition');
      rearPhone.style.removeProperty('transform');
      rearPhone.style.removeProperty('opacity');
      progressBar.style.removeProperty('transform');
    };

    const updateScrollMotion = () => {
      frameId = 0;
      if (motionPreference.matches) {
        clearScrollMotion();
        return;
      }

      const storyRect = story.getBoundingClientRect();
      const storyTop = storyRect.top + window.scrollY;
      let scrollStart = storyTop;
      let scrollDistance = Math.max(1, story.offsetHeight);

      if (wideScreen.matches) {
        const stickyOffset = Number.parseFloat(window.getComputedStyle(hero).top) || 0;
        scrollStart = Math.max(0, storyTop - stickyOffset);
        scrollDistance = Math.max(1, story.offsetHeight - hero.offsetHeight);
      } else {
        const artTop = art.getBoundingClientRect().top + window.scrollY;
        scrollStart = Math.max(0, artTop - (window.innerHeight * 0.72));
        scrollDistance = Math.max(320, window.innerHeight * 0.68);
      }

      const progress = Math.max(0, Math.min(1, (window.scrollY - scrollStart) / scrollDistance));
      const motionProgress = progress * (2 - progress);
      const artWidth = art.clientWidth;
      const artHeight = art.clientHeight;
      const frontShift = -artWidth * (wideScreen.matches ? 0.2 : 0.11) * motionProgress;
      const frontRise = -artHeight * (wideScreen.matches ? 0.06 : 0.1) * motionProgress;
      const frontScale = 1 + (0.36 * motionProgress);
      const exitProgress = wideScreen.matches
        ? Math.max(0, Math.min(1, (window.scrollY - (scrollStart + scrollDistance)) / Math.max(1, hero.offsetHeight)))
        : progress;
      const exitFade = Math.max(0, Math.min(1, (exitProgress - 0.88) / 0.12));

      frontPhone.style.transform = `translate3d(${frontShift}px, ${frontRise}px, 0) rotateY(${-18 + (18 * motionProgress)}deg) rotateZ(${7 - (7 * motionProgress)}deg) scale(${frontScale})`;
      if (exitFade > 0) {
        art.style.transition = 'none';
        art.style.opacity = String(1 - exitFade);
      } else {
        art.style.removeProperty('opacity');
        art.style.removeProperty('transition');
      }
      rearPhone.style.transform = `translate3d(${-artWidth * 0.26 * motionProgress}px, ${-artHeight * 0.12 * motionProgress}px, 0) rotateY(${34 * motionProgress}deg) rotateZ(${-22 * motionProgress}deg) scale(${1 - (0.12 * motionProgress)})`;
      rearPhone.style.opacity = String(1 - (0.7 * motionProgress));
      progressBar.style.transform = `scaleX(${motionProgress})`;
    };

    const scheduleUpdate = () => {
      if (motionPreference.matches) {
        clearScrollMotion();
        return;
      }
      if (!frameId) frameId = window.requestAnimationFrame(updateScrollMotion);
    };

    const startListening = () => {
      if (motionPreference.matches) return;
      window.addEventListener('scroll', scheduleUpdate, { passive: true });
      window.addEventListener('resize', scheduleUpdate, { passive: true });
      scheduleUpdate();
    };

    const stopListening = () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
      clearScrollMotion();
    };

    const handleMotionPreference = () => {
      if (motionPreference.matches) stopListening();
      else startListening();
    };

    startListening();
    motionPreference.addEventListener('change', handleMotionPreference);
    wideScreen.addEventListener('change', scheduleUpdate);

    return () => {
      stopListening();
      motionPreference.removeEventListener('change', handleMotionPreference);
      wideScreen.removeEventListener('change', scheduleUpdate);
    };
  }, []);

  useEffect(() => {
    const panel = homeRef.current?.querySelector('.ph-upgrade-art');
    if (!panel) return undefined;

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frameId = 0;
    const reset = () => {
      ['--ph-swirl-angle', '--ph-swirl-x', '--ph-swirl-y', '--ph-swirl-orbit']
        .forEach((property) => panel.style.removeProperty(property));
    };
    const update = () => {
      frameId = 0;
      if (motionPreference.matches) {
        reset();
        return;
      }
      const { top, height } = panel.getBoundingClientRect();
      if (top > window.innerHeight || top + height < 0) return;
      const progress = Math.max(0, Math.min(1, (window.innerHeight - top) / (window.innerHeight + height)));
      const swirl = Math.sin(progress * Math.PI * 2);
      panel.style.setProperty('--ph-swirl-angle', `${swirl * 3}deg`);
      panel.style.setProperty('--ph-swirl-x', `${swirl * 8}px`);
      panel.style.setProperty('--ph-swirl-y', `${-Math.sin(progress * Math.PI) * 6}px`);
      panel.style.setProperty('--ph-swirl-orbit', `${progress * 24}deg`);
    };
    const scheduleUpdate = () => {
      if (!frameId) frameId = window.requestAnimationFrame(update);
    };
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    motionPreference.addEventListener('change', scheduleUpdate);
    scheduleUpdate();
    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      motionPreference.removeEventListener('change', scheduleUpdate);
      if (frameId) window.cancelAnimationFrame(frameId);
      reset();
    };
  }, []);

  return (
    <div className="phoneify-home" ref={homeRef}>
      <div className="ph-hero-story" ref={heroStoryRef}>
      <section className="ph-hero" aria-labelledby="ph-hero-title">
        <div className="ph-hero-grid" aria-hidden="true" />
        <div className="ph-hero-glow ph-hero-glow--violet" aria-hidden="true" />
        <div className="ph-hero-glow ph-hero-glow--mint" aria-hidden="true" />

        <div className="ph-shell ph-hero-layout">
          <div className="ph-hero-copy ph-reveal" data-reveal>
            <p className="ph-eyebrow"><span className="ph-eyebrow-mark" /> THE PHONEIFY UPGRADE STUDIO</p>
            <h1 id="ph-hero-title">
              Find your next phone.
              <span>Give your old one a next chapter.</span>
            </h1>
            <p className="ph-hero-description">
              Explore pre-owned iPhones with the details up front, or trade in your current phone through a clear estimate, inspection, and offer process.
            </p>

            <div className="ph-hero-actions">
              <Link to="/buy" className="ph-button ph-button--mint">
                Explore phones<ArrowIcon />
              </Link>
              <Link to="/sell" className="ph-button ph-button--glass">
                Trade in your phone<ArrowIcon />
              </Link>
              <Link to="/project-demo" className="ph-text-link">
                Explain the phone lifecycle<ArrowIcon />
              </Link>
            </div>

            <div className="ph-proof-row" aria-label="Phoneify marketplace features">
              <span><CheckIcon /> Listing condition details</span>
              <span><CheckIcon /> Stock status shown</span>
              <span><CheckIcon /> Inspection-led offers</span>
            </div>
          </div>

          <div className="ph-hero-art ph-reveal" data-reveal style={{ '--reveal-delay': '130ms' }} aria-hidden="true">
            <div className="ph-orbit ph-orbit--one" aria-hidden="true" />
            <div className="ph-orbit ph-orbit--two" aria-hidden="true" />
            <div className="ph-device ph-device--rear" aria-hidden="true">
              <HeroPhoneFrames side="rear" />
            </div>
            <div className="ph-device ph-device--front" aria-hidden="true">
              <HeroPhoneFrames side="front" />
            </div>
            <div className="ph-hero-note ph-hero-note--top">
              <span className="ph-note-icon">↗</span>
              <span><strong>BUY</strong><small>Find a phone to keep</small></span>
            </div>
            <div className="ph-hero-note ph-hero-note--bottom">
              <span className="ph-note-icon ph-note-icon--mint">↻</span>
              <span><strong>TRADE</strong><small>Give yours a next chapter</small></span>
            </div>
            <p className="ph-hero-art-caption">DISCOVER <span /> TRADE <span /> UPGRADE</p>
          </div>
        </div>

        <a className="ph-scroll-cue" href="#showroom" aria-label="Scroll to featured phones">
          <span className="ph-scroll-line" /> Scroll to explore
        </a>
        <div className="ph-story-progress" aria-hidden="true"><span /></div>
      </section>
      </div>

      <section id="showroom" className="ph-showroom ph-section" aria-labelledby="ph-showroom-title">
        <div className="ph-shell">
          <div className="ph-section-heading ph-reveal" data-reveal>
            <div>
              <p className="ph-section-kicker">THE CURRENT LINEUP</p>
              <h2 id="ph-showroom-title">Phones ready for a new story.</h2>
              <p>Browse models from the live catalog. Check each listing for its condition, storage, price, and available details.</p>
            </div>
            <Link to="/buy" className="ph-text-link ph-text-link--dark">
              See the full catalog<ArrowIcon />
            </Link>
          </div>

          {featuredPhonesLoading ? (
            <div className="ph-product-grid" aria-label="Loading featured phones" aria-busy="true">
              {[0, 1, 2].map((item) => <div className="ph-product-skeleton" key={item} aria-hidden="true"><span /><i /><b /></div>)}
            </div>
          ) : featuredPhones.length ? (
            <div className="ph-product-grid">
              {featuredPhones.map((phone, index) => <PhoneCard key={phone.key || phone.model} phone={phone} index={index} />)}
            </div>
          ) : (
            <div className="ph-catalog-empty" role="status">
              <span className="ph-empty-mark">✳</span>
              <div>
                <strong>{featuredPhonesFailed ? 'Featured phones could not load.' : 'No phones are listed right now.'}</strong>
                <p>{featuredPhonesFailed ? 'The catalog may still be available. Open it to check the latest listings.' : 'Check back soon, or start your trade-in journey.'}</p>
              </div>
              <Link to="/buy" className="ph-button ph-button--dark">Open catalog<ArrowIcon /></Link>
            </div>
          )}
        </div>
      </section>

      <section id="trade-in" className="ph-upgrade ph-section" aria-labelledby="ph-upgrade-title">
        <div className="ph-shell ph-upgrade-layout">
          <div className="ph-upgrade-art ph-reveal" data-reveal aria-hidden="true">
            <div className="ph-upgrade-halo" />
            <div className="ph-upgrade-path"><span /><span /><span /><span /><span /></div>
            <img
              className="ph-upgrade-product-image"
              src="/phoneify-tradein-phones.png"
              alt=""
              loading="lazy"
              decoding="async"
              draggable="false"
            />
            <div className="ph-upgrade-label ph-upgrade-label--old">YOUR CURRENT PHONE</div>
            <div className="ph-upgrade-label ph-upgrade-label--new">WHAT'S NEXT</div>
          </div>

          <div className="ph-upgrade-copy ph-reveal" data-reveal style={{ '--reveal-delay': '120ms' }}>
            <p className="ph-section-kicker ph-section-kicker--light">A CLEARER WAY TO TRADE IN</p>
            <h2 id="ph-upgrade-title">An estimate is just the beginning.</h2>
            <p className="ph-upgrade-description">
              Share your phone details to get an estimate. After an in-person inspection, review the offer, accept it or counter, and follow the request through final approval.
            </p>

            <div className="ph-trade-steps" aria-label="Trade-in steps">
              <div><span>01</span><strong>Estimate</strong></div>
              <i aria-hidden="true" />
              <div><span>02</span><strong>Inspection</strong></div>
              <i aria-hidden="true" />
              <div><span>03</span><strong>Agree</strong></div>
            </div>

            <Link to="/sell" className="ph-button ph-button--mint">
              Start your estimate<ArrowIcon />
            </Link>
            <p className="ph-honesty-note">Your final offer can change after inspection. You can review it before deciding.</p>
          </div>
        </div>
      </section>

      <section className="ph-journeys ph-section" aria-labelledby="ph-journeys-title">
        <div className="ph-shell">
          <div className="ph-centered-heading ph-reveal" data-reveal>
            <p className="ph-section-kicker">TWO WAYS TO MOVE FORWARD</p>
            <h2 id="ph-journeys-title">Your upgrade, at your pace.</h2>
            <p>Start with the journey that fits you. The next step is always clear.</p>
          </div>

          <div className="ph-step-grid">
            <StepCard number="01" eyebrow="BUY A PHONE" title="Choose with more context" to="/buy" linkLabel="Explore the catalog" delay={0}>
              Compare listed phones, review condition and unit details, then check stock before placing an order.
            </StepCard>
            <StepCard number="02" eyebrow="TRADE IN" title="Know what happens next" to="/sell" linkLabel="See your estimate" delay={100}>
              Describe your phone, schedule an inspection, and review the offer before you accept or counter.
            </StepCard>
          </div>

          <div className="ph-process-band ph-reveal" data-reveal>
            <div className="ph-process-mark" aria-hidden="true"><span /><span /><span /></div>
            <p><strong>One marketplace.</strong> Clear details on the way in, clear steps on the way out.</p>
            <Link to="/about" className="ph-text-link ph-text-link--dark">How Phoneify works<ArrowIcon /></Link>
          </div>
        </div>
      </section>

      <section className="ph-final-cta" aria-labelledby="ph-final-title">
        <div className="ph-final-glow" aria-hidden="true" />
        <div className="ph-shell ph-final-content ph-reveal" data-reveal>
          <p className="ph-section-kicker ph-section-kicker--light">DISCOVER · TRADE · UPGRADE</p>
          <h2 id="ph-final-title">Your next chapter starts with a choice.</h2>
          <p>Browse the live catalog, or see what your current phone could be worth.</p>
          <div className="ph-hero-actions ph-hero-actions--center">
            <Link to="/buy" className="ph-button ph-button--mint">Find your next phone<ArrowIcon /></Link>
            <Link to="/sell" className="ph-button ph-button--glass">Trade in your phone<ArrowIcon /></Link>
          </div>
        </div>
      </section>
    </div>
  );
}
