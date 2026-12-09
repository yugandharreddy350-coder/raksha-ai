export interface CommunicationAgentOutput {
  language: string;
  userMessage: string;
  conciseSafetyInstructions: string[];
  officialEmergencyNumbers: {
    nationalEmergency: string;
    ambulance: string;
    fire: string;
    police: string;
    ndmaHelpline: string;
  };
  disclaimer: string;
}

export async function runCommunicationAgent(params: {
  language: string;
  baseReply: string;
  safetyInstructions: string[];
  isLifeThreatening: boolean;
  requiresHumanApproval: boolean;
}): Promise<CommunicationAgentOutput> {
  const emergencyNotice = params.isLifeThreatening
    ? 'URGENT: If anyone is in immediate danger, call 112 (India National Emergency) or 108 (Ambulance) immediately.'
    : 'For immediate life-safety assistance in India, dial 112.';

  const approvalNote = params.requiresHumanApproval
    ? 'Recommended responder/supply actions have been queued for verified authority approval.'
    : '';

  return {
    language: params.language,
    userMessage: [params.baseReply, approvalNote].filter(Boolean).join(' '),
    conciseSafetyInstructions: [emergencyNotice, ...params.safetyInstructions].slice(0, 4),
    officialEmergencyNumbers: {
      nationalEmergency: '112',
      ambulance: '108',
      fire: '101',
      police: '100',
      ndmaHelpline: '1078',
    },
    disclaimer:
      'AI guidance is advisory only. Official emergency dispatch and road clearance require verified human authority confirmation.',
  };
}
