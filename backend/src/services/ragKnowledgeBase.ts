/**
 * RAKSHA AI Verified Disaster Knowledge Base (RAG Retriever)
 * Indexed chunks from NDMA India Guidelines, IMD Advisories, and Medical First-Aid SOPs.
 */

export interface KnowledgeChunk {
  id: string;
  topic: string;
  category: 'flood' | 'fire' | 'earthquake' | 'cyclone' | 'landslide' | 'medical' | 'helplines' | 'general';
  source: string;
  title: string;
  content: string;
  keywords: string[];
}

const KNOWLEDGE_CORPUS: KnowledgeChunk[] = [
  {
    id: 'ndma-flood-01',
    topic: 'Flood & Urban Waterlogging Response',
    category: 'flood',
    source: 'NDMA India Flood Guidelines',
    title: 'Immediate Actions During Floods & Rising Water',
    content:
      'Move immediately to higher ground or upper floors. Turn off main electrical breakers and LPG gas cylinders if safe to reach. Never walk, wade, or drive through moving floodwater — 15 cm of fast-flowing water can knock an adult off their feet, and 60 cm can sweep away most vehicles. Keep away from fallen power lines, electric poles, and open manholes. Drink only boiled or chlorinated water. Call 112 or 1078 (NDMA) if stranded.',
    keywords: ['flood', 'water', 'varada', 'వరద', 'बाढ़', 'വെള്ളം', 'வெள்ளம்', 'drowning', 'marooned', 'boat', 'rescue'],
  },
  {
    id: 'ndma-fire-01',
    topic: 'Fire & Smoke Evacuation',
    category: 'fire',
    source: 'NDMA Fire Safety SOP',
    title: 'Building Fire Evacuation & Burn First-Aid',
    content:
      'Raise the alarm immediately and dial 101 (Fire Brigade) or 112. Evacuate via staircases — NEVER use elevators. Stay low to the floor and crawl beneath thick smoke where breathable air remains. Check closed doors with the back of your hand before opening; if hot, seal gaps with wet cloth and signal from a window. If clothes catch fire: Stop, Drop, and Roll. Do not pour water on electrical or oil fires. For minor burns, cool under clean running water for 20 minutes; never apply butter, oil, or toothpaste.',
    keywords: ['fire', 'smoke', 'burn', 'short circuit', 'gas leak', 'आग', 'అగ్ని', 'தீ', '101'],
  },
  {
    id: 'ndma-eq-01',
    topic: 'Earthquake Drop Cover Hold',
    category: 'earthquake',
    source: 'NDMA Earthquake Preparedness',
    title: 'What To Do During & After Earthquake Shaking',
    content:
      'During shaking: DROP onto hands and knees, COVER your head and neck under a sturdy table or against an interior load-bearing wall away from windows, and HOLD ON until shaking stops. Do NOT run outside or use elevators during shaking. If outdoors, move to an open area away from buildings, trees, and overhead cables. After shaking stops, expect aftershocks, evacuate damaged buildings cautiously, and do not light matches if you smell gas.',
    keywords: ['earthquake', 'tremor', 'seismic', 'building collapse', 'भूकंप', 'భూకంపం', 'நிலநடுக்கம்'],
  },
  {
    id: 'ndma-cyclone-01',
    topic: 'Cyclone & Coastal Storm Surge',
    category: 'cyclone',
    source: 'IMD & NDMA Cyclone SOP',
    title: 'Cyclone Warning, Shelter & Eye-of-Storm Rule',
    content:
      'Evacuate coastal low-lying areas early when IMD/SDMA issues Red or Orange cyclone alerts. Store 3 days of drinking water, dry food, medicines, and torch batteries in waterproof bags. Stay inside the strongest interior room away from glass windows. CRITICAL: Do not venture outside during the sudden calm "eye" of the cyclone — violent winds resume abruptly from the opposite direction.',
    keywords: ['cyclone', 'storm', 'wind', 'coastal', 'surge', 'imd', 'चक्रवात', 'తుఫాను', 'புயல்'],
  },
  {
    id: 'ndma-landslide-01',
    topic: 'Landslide & Hill Slope Hazards',
    category: 'landslide',
    source: 'NDMA Landslide Management',
    title: 'Landslide Warning Signs & Evacuation',
    content:
      'Watch for sudden muddy stream water, cracking sounds from trees/rocks, or doors/windows jamming during heavy hill rainfall. Move immediately perpendicular to the landslide path to higher stable ground. Do not cross bridges or roads near unstable slopes or debris flows.',
    keywords: ['landslide', 'mudslide', 'hill', 'slope', 'boulder', 'भूस्खलन', 'కొండచరియ'],
  },
  {
    id: 'med-firstaid-01',
    topic: 'Medical Emergency & Trauma First Aid',
    category: 'medical',
    source: 'MoHFW / Red Cross India First-Aid Protocol',
    title: 'Bleeding Control, Cardiac/Unconscious Patient & Ambulance',
    content:
      'Dial 108 (Ambulance) or 112 immediately for chest pain, severe bleeding, difficulty breathing, stroke symptoms, poisoning, or major trauma. Ensure scene safety before approaching. For heavy bleeding, apply firm direct pressure with a clean cloth or sterile dressing without removing soaked layers (add more cloth on top). Do NOT move a road-accident victim with suspected neck/spinal injury unless there is imminent fire/collapse danger. Do not give water or food to an unconscious person.',
    keywords: ['medical', 'ambulance', 'bleeding', 'accident', 'injury', 'heart', 'chest pain', 'unconscious', '108', 'एम्बुलेंस', 'ఆసుపత్రి', 'అంబులెన్స్', 'மருத்துவ'],
  },
  {
    id: 'india-helplines-01',
    topic: 'Verified India Official Emergency Helplines',
    category: 'helplines',
    source: 'Government of India ERSS / NDMA',
    title: 'Official National Emergency Numbers in India',
    content:
      '112: National Emergency Response Support System (Police, Fire, Medical). 108: Emergency Medical / Ambulance Service. 101: Fire Brigade. 100: Police Control Room. 1078: NDMA Disaster Management Helpline. 1070: State Emergency Operations Centre (SEOC). 1077: District Emergency Operations Centre (DEOC). 1091: Women Helpline. 1098: Childline.',
    keywords: ['112', '108', '101', '100', '1078', 'helpline', 'number', 'phone', 'contact', 'call', 'police', 'fire'],
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function searchDisasterKnowledgeRag(query: string, categoryHint?: string, topK = 3): Array<{
  id: string;
  title: string;
  source: string;
  category: string;
  content: string;
  relevanceScore: number;
}> {
  const queryTokens = tokenize(query);
  const scored = KNOWLEDGE_CORPUS.map((chunk) => {
    let score = 0;
    if (categoryHint && chunk.category === categoryHint.toLowerCase()) {
      score += 4;
    }
    const haystack = `${chunk.title} ${chunk.topic} ${chunk.content} ${chunk.keywords.join(' ')}`.toLowerCase();
    for (const tok of queryTokens) {
      if (chunk.keywords.some((k) => k.toLowerCase().includes(tok) || tok.includes(k.toLowerCase()))) {
        score += 3;
      } else if (haystack.includes(tok)) {
        score += 1;
      }
    }
    return {
      id: chunk.id,
      title: chunk.title,
      source: chunk.source,
      category: chunk.category,
      content: chunk.content,
      relevanceScore: score,
    };
  });

  scored.sort((a, b) => b.relevanceScore - a.relevanceScore);
  const results = scored.filter((s) => s.relevanceScore > 0).slice(0, topK);
  if (results.length === 0) {
    // Always return official helplines + general safety if query is broad
    return scored.filter((s) => s.id === 'india-helplines-01').concat(scored.slice(0, 1));
  }
  return results;
}
