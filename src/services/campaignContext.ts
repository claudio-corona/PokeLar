// CAM-D candidate request context. No global selected campaign, no localStorage.
// Instantiate per authenticated application/tab. Wiring to all callers is a
// separate cutover gate; never reinterpret an already-issued request.
export type CampaignMembership = {
  campaignId: string;
  role: 'master' | 'trainer';
  status: 'active' | 'archived';
  revision: string;
  trainerId: string | null;
};
export type ScopedRequest = {
  readonly campaignId: string;
  readonly revision: string;
  readonly epoch: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
  finish(): void;
};
export class StaleCampaignResponse extends Error {
  constructor(public readonly mutationMayHaveCommitted: boolean) {
    super('Risposta relativa a un contesto campagna non più selezionato.');
    this.name = 'StaleCampaignResponse';
  }
}
export class CampaignRequestContext {
  private selected: CampaignMembership | null = null;
  private epoch = 0;
  private readonly reads = new Set<AbortController>();

  select(next: CampaignMembership | null): void {
    // Includes logout/revocation and refresh of membership/lifecycle revision.
    this.epoch++;
    for (const read of this.reads) read.abort();
    this.reads.clear();
    this.selected = next ? { ...next } : null;
  }
  begin(mutation = false): ScopedRequest {
    const current = this.selected;
    if (!current) throw new Error('Seleziona una campagna autorizzata.');
    if (mutation && current.status !== 'active') throw new Error('Campagna in sola lettura.');
    const controller = mutation ? undefined : new AbortController();
    if (controller) this.reads.add(controller);
    const epoch = this.epoch;
    return {
      campaignId: current.campaignId,
      revision: current.revision,
      epoch,
      headers: Object.freeze({
        'X-Pokelar-Campaign': current.campaignId,
        'X-Pokelar-Context-Revision': current.revision,
      }),
      signal: controller?.signal,
      finish: () => { if (controller) this.reads.delete(controller); },
    };
  }
  assertCurrent(request: ScopedRequest, mutation = false): void {
    if (request.epoch !== this.epoch || request.campaignId !== this.selected?.campaignId ||
        request.revision !== this.selected?.revision) {
      // A stale mutation response is not evidence that the mutation failed.
      // Reconcile the original request receipt in its original campaign.
      throw new StaleCampaignResponse(mutation);
    }
  }
}
