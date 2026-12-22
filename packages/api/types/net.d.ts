export interface Network {
  fetch(url: string, init?: RequestInit): Promise<Response>;
}
