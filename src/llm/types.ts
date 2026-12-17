export interface LlmRequest {
  system: string;
  user: string;
  maxTokens?: number;
}

/** 评审用的 LLM 抽象：换模型/换厂商只需要实现这个接口 */
export interface LlmClient {
  readonly id: string;
  complete(req: LlmRequest): Promise<string>;
}
