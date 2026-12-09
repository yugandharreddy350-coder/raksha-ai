export interface SafetyGuideSection {
  id: string;
  title: string;
  category: string;
  doItems: string[];
  dontItems: string[];
  helpline: string;
}

export const OFFLINE_SAFETY_GUIDES: SafetyGuideSection[] = [
  {
    id: 'flood',
    title: 'Flood & Waterlogging Safety',
    category: 'Flood',
    helpline: '112 / 1078',
    doItems: [
      'Move immediately to higher ground or upper floors before water rises.',
      'Turn off main electricity and gas valves if instructed or safe to do so.',
      'Keep drinking water, torch, medicines, and important documents in waterproof bags.',
      'Follow verified evacuation routes from District Disaster Management Authority (DDMA).',
    ],
    dontItems: [
      'Never walk, swim, or drive through moving floodwater (15 cm can knock you down).',
      'Do not touch fallen power lines or electrical equipment while standing in water.',
      'Avoid consuming flood-contaminated water; use boiled or chlorinated water.',
    ],
  },
  {
    id: 'fire',
    title: 'Fire Evacuation & Smoke Safety',
    category: 'Fire',
    helpline: '101 / 112',
    doItems: [
      'Activate the nearest fire alarm and alert everyone nearby immediately.',
      'Stay low to the floor where air is cleaner and crawl under thick smoke.',
      'Use stairs to evacuate; check doors with the back of your hand before opening.',
      'If clothes catch fire: STOP, DROP, and ROLL.',
    ],
    dontItems: [
      'Never use elevators during a fire emergency.',
      'Never re-enter a burning building for belongings.',
      'Do not use water on electrical or oil/grease fires.',
    ],
  },
  {
    id: 'earthquake',
    title: 'Earthquake Response (Drop, Cover, Hold)',
    category: 'Earthquake',
    helpline: '112 / 1078',
    doItems: [
      'DROP onto your hands and knees, COVER your head/neck under a sturdy table, and HOLD ON.',
      'If outdoors, move to a clear open space away from buildings, trees, and streetlights.',
      'Expect aftershocks and evacuate damaged structures cautiously after shaking stops.',
    ],
    dontItems: [
      'Do not run outside while strong shaking is ongoing (falling glass/masonry risk).',
      'Do not stand in doorways or near exterior windows.',
      'Do not light matches or open flames if you smell gas.',
    ],
  },
  {
    id: 'cyclone',
    title: 'Cyclone Preparedness & Shelter',
    category: 'Cyclone',
    helpline: '112 / 1078',
    doItems: [
      'Board up glass windows, secure loose outdoor items, and charge emergency phones/power banks.',
      'Evacuate coastal low-lying areas early when IMD/SDMA issues storm surge warnings.',
      'Stay indoors inside the strongest interior room during peak winds.',
    ],
    dontItems: [
      'Do not go outside during the calm "eye" of the cyclone — winds return suddenly from the opposite direction.',
      'Do not venture into the sea or flooded coastal roads.',
    ],
  },
  {
    id: 'first_aid',
    title: 'Emergency First-Aid Basics',
    category: 'First Aid',
    helpline: '108 / 112',
    doItems: [
      'Ensure scene safety first, then check responsiveness and breathing.',
      'Dial 108 or 112 immediately for severe bleeding, chest pain, unconsciousness, or trauma.',
      'Apply firm, direct pressure with a clean cloth to control heavy bleeding.',
      'Keep an injured person warm and still unless in immediate danger (fire/collapse).',
    ],
    dontItems: [
      'Do not move someone with suspected neck or spinal injury unless imminent danger exists.',
      'Do not give food or water to an unconscious or semi-conscious person.',
    ],
  },
];
