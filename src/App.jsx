import { useState } from "react";

const business = {
  name: "Orla's Kitchen",
  email: "orlaskitchen5@gmail.com",
  whatsapp: "08037727586",
  address: "12 Dhamijah Avenue, Trans-Ekulu, Enugu, Nigeria",
};

function App() {
  const [language, setLanguage] = useState("English");
  const [currency, setCurrency] = useState("NGN");

  return (
    <main>
      <div className="topbar">
        <span>Quality Nigerian foodstuffs, thoughtfully sourced.</span>
        <div className="selectors">
          <label>
            <span className="sr-only">Language</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value)}>
              <option>English</option>
              <option>French</option>
              <option>Spanish</option>
              <option>Portuguese</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Currency</span>
            <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
              <option value="NGN">NGN ₦</option>
              <option value="USD">USD $</option>
              <option value="GBP">GBP £</option>
              <option value="EUR">EUR €</option>
            </select>
          </label>
        </div>
      </div>

      <header className="header">
        <a className="brand" href="/" aria-label="Orla's Kitchen home">
          <span className="brand-mark">OK</span>
          <span><strong>Orla's Kitchen</strong><small>FROM NATURE'S BOUNTY TO YOUR KITCHEN</small></span>
        </a>
        <nav>
          <a href="#products">Products</a>
          <a href="#how-it-works">How it works</a>
          <a href="#contact">Contact</a>
        </nav>
        <a className="outline-button" href="mailto:orlaskitchen5@gmail.com">Make an enquiry</a>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">A taste of home, wherever you are</p>
          <h1>Good food brings<br /><em>everyone</em> together.</h1>
          <p className="intro">Discover Nigerian foodstuffs from Orla's Kitchen. Browse our catalogue, tell us what you need, and let our team prepare a quotation for you.</p>
          <div className="hero-actions">
            <a className="primary-button" href="#products">Explore products</a>
            <a className="text-link" href="#how-it-works">How ordering works <span aria-hidden="true">→</span></a>
          </div>
          <div className="trust-note"><span>✦</span> Enquiries welcome from Nigeria and beyond</div>
        </div>
        <div className="hero-art" aria-label="Decorative food-inspired illustration">
          <div className="sun"></div><div className="plate"><div className="leaf leaf-one"></div><div className="leaf leaf-two"></div><div className="food-dot dot-one"></div><div className="food-dot dot-two"></div><div className="food-dot dot-three"></div></div>
          <div className="art-caption">Made with care<br /><strong>from Nigeria</strong></div>
        </div>
      </section>

      <section className="intro-strip" id="how-it-works">
        <div><span className="number">01</span><strong>Browse</strong><p>Explore products added to our catalogue.</p></div>
        <div><span className="number">02</span><strong>Enquire</strong><p>Tell us the products and quantities you need.</p></div>
        <div><span className="number">03</span><strong>Get a quote</strong><p>We discuss your request and prepare a quotation.</p></div>
        <div><span className="number">04</span><strong>Pay by transfer</strong><p>Bank-transfer instructions are provided with your order.</p></div>
      </section>

      <section className="products section" id="products">
        <div className="section-heading">
          <div><p className="eyebrow">Our catalogue</p><h2>Explore our products</h2></div>
          <p>Our product selection is updated by the Orla's Kitchen team. Contact us if you cannot find what you need.</p>
        </div>
        <div className="empty-catalogue">
          <span className="catalogue-icon">✳</span>
          <h3>Our catalogue is being prepared</h3>
          <p>New products will appear here as they are added. You can contact us with a product enquiry in the meantime.</p>
          <a className="primary-button" href={`https://wa.me/2348037727586?text=${encodeURIComponent("Hello Orla's Kitchen, I would like to make a product enquiry.")}`}>Enquire on WhatsApp</a>
        </div>
      </section>

      <section className="quote-band">
        <p className="eyebrow">From our kitchen to yours</p>
        <h2>Looking for something special?</h2>
        <p>Send us an enquiry. We'll discuss availability, quantities and delivery options with you.</p>
        <a className="light-button" href={`https://wa.me/2348037727586?text=${encodeURIComponent("Hello Orla's Kitchen, I would like to make an enquiry.")}`}>Chat with us</a>
      </section>

      <footer id="contact">
        <div className="footer-brand"><strong>Orla's Kitchen</strong><p>From Nature's Bounty To Your Kitchen</p></div>
        <div><strong>Contact</strong><a href="mailto:orlaskitchen5@gmail.com">{business.email}</a><a href="https://wa.me/2348037727586">WhatsApp: {business.whatsapp}</a></div>
        <div><strong>Visit us</strong><p>{business.address}</p></div>
        <small className="copyright">© {new Date().getFullYear()} Orla's Kitchen. All rights reserved.</small>
      </footer>
    </main>
  );
}

export default App;
