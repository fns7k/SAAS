import { RevealText } from '../motion/RevealText';

export function HeroSection() {
  return <section id="inicio" className="editorial-hero relative isolate grid min-h-screen place-items-center text-center">
    <img className="absolute inset-0 -z-20 h-full w-full object-cover" src="/editorial-forest.webp" alt="" fetchPriority="high" />
    <div className="editorial-hero-shade absolute inset-0 -z-10" />
    <RevealText><p className="editorial-kicker">Circle Atendimento</p>
      <h1>O futuro escuta<span>.</span></h1>
      <p className="mx-auto mt-6 max-w-md px-4">Inteligência para responder. Presença para entender.</p>
    </RevealText>
    <a className="editorial-scroll absolute bottom-9" href="#historia">Role para descobrir</a>
  </section>;
}
