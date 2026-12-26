import { MotionConfig } from "framer-motion";
import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import About from "./components/About";
import Skills from "./components/Skills";
import Experience from "./components/Experience";
import Projects from "./components/Projects";
import CaseStudy from "./components/CaseStudy";
import Contact from "./components/Contact";
import Footer from "./components/Footer";
import ChatWidget from "./components/Chatbot/ChatWidget";
import { caseStudies } from "./data/portfolio";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-black text-white">
        <Navbar />
        <main className="overflow-x-clip">
          <Hero />
          <About />
          <Skills />
          <Experience />
          <Projects />
          {caseStudies.map((study, i) => (
            <CaseStudy key={study.id} study={study} number={`0${4 + i}`} />
          ))}
          <Contact />
        </main>
        <Footer />
        <ChatWidget />
      </div>
    </MotionConfig>
  );
}
