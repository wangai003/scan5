/**
 * Static engine adapter layer for canonical contracts.
 * Provides adapters to convert existing static scanner code to work with the contract layer.
 */

export {
  createStaticContextAdapter,
  adaptRuleContextToStaticContext,
} from "./static-context-adapter";

export {
  adaptSecurityRuleToDefinition,
  adaptSecurityRulesToDefinitions,
  adaptDefinitionToSecurityRule,
} from "./rule-definition-adapter";

export {
  type ContractRuleExecutorOptions,
  ContractRuleExecutor,
} from "./contract-rule-executor";
