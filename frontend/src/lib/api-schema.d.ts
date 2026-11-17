export interface paths {
    "/api/demo2/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Configuration */
        get: operations["configuration_api_demo2_config_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create */
        post: operations["create_api_demo2_sessions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get */
        get: operations["get_api_demo2_sessions__session_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Message */
        post: operations["message_api_demo2_sessions__session_id__messages_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit */
        patch: operations["edit_api_demo2_sessions__session_id__profile_patch"];
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}/skip": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Skip */
        post: operations["skip_api_demo2_sessions__session_id__skip_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}/discard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Discard */
        post: operations["discard_api_demo2_sessions__session_id__discard_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}/plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Generate */
        post: operations["generate_api_demo2_sessions__session_id__plan_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}/continue-latest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Continue Latest */
        post: operations["continue_latest_api_demo2_sessions__session_id__continue_latest_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/demo2/sessions/{session_id}/plans/{plan_id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Export */
        get: operations["export_api_demo2_sessions__session_id__plans__plan_id__export_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health */
        get: operations["health_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Configuration */
        get: operations["configuration_api_config_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Session */
        post: operations["create_session_api_sessions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Session */
        get: operations["get_session_api_sessions__session_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/wellness/answers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Answer Wellness */
        post: operations["answer_wellness_api_sessions__session_id__wellness_answers_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Patch Profile */
        patch: operations["patch_profile_api_sessions__session_id__profile_patch"];
        trace?: never;
    };
    "/api/sessions/{session_id}/profile/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm Profile */
        post: operations["confirm_profile_api_sessions__session_id__profile_confirm_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/extract-profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Extract Profile */
        post: operations["extract_profile_api_sessions__session_id__extract_profile_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/advisor": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Advisor Message */
        post: operations["advisor_message_api_sessions__session_id__advisor_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/advisor/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Advisor Confirm */
        post: operations["advisor_confirm_api_sessions__session_id__advisor_confirm_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/advisor/dismiss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Advisor Dismiss */
        post: operations["advisor_dismiss_api_sessions__session_id__advisor_dismiss_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/advisor/stream": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Advisor Stream */
        post: operations["advisor_stream_api_sessions__session_id__advisor_stream_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/advisor/stream/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancel Answer */
        post: operations["cancel_answer_api_sessions__session_id__advisor_stream_cancel_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/profile/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reject Profile */
        post: operations["reject_profile_api_sessions__session_id__profile_reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/extract-profile/discard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Discard Input */
        post: operations["discard_input_api_sessions__session_id__extract_profile_discard_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/answers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Answer */
        post: operations["answer_api_sessions__session_id__answers_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/stop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Stop */
        post: operations["stop_api_sessions__session_id__stop_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resume */
        post: operations["resume_api_sessions__session_id__resume_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/recommendations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Recommend */
        post: operations["recommend_api_sessions__session_id__recommendations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/optimize": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Optimize */
        post: operations["optimize_api_sessions__session_id__optimize_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Runs */
        get: operations["runs_api_sessions__session_id__runs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/runs/{run_id}/plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Export Plan */
        get: operations["export_plan_api_sessions__session_id__runs__run_id__plan_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/audit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Audit */
        get: operations["audit_api_sessions__session_id__audit_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AcquisitionDecision */
        AcquisitionDecision: {
            /**
             * Action
             * @enum {string}
             */
            action: "CONFIRM" | "ASK" | "CLARIFY" | "GENERATE" | "STOP";
            /** Feature Id */
            feature_id?: string | null;
            /** Question Id */
            question_id?: string | null;
            /** Reason Code */
            reason_code: string;
            /** Related Rule Ids */
            related_rule_ids?: string[];
        };
        /** ActiveQuestion */
        ActiveQuestion: {
            /** Instance Id */
            instance_id: string;
            /** Question Id */
            question_id: string;
            /** Feature Id */
            feature_id: string;
            /**
             * Action
             * @enum {string}
             */
            action: "ASK" | "CLARIFY";
            /** Text */
            text: string;
            /** Options */
            options: {
                [key: string]: string;
            };
            /** Help Text */
            help_text: string;
            /** Clarification Number */
            clarification_number: number;
        };
        /** AdvisorMessageRequest */
        AdvisorMessageRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Text */
            text: string;
            /** Question Instance Id */
            question_instance_id?: string | null;
            /**
             * Interaction Mode
             * @default review
             * @enum {string}
             */
            interaction_mode: "review" | "conversation";
            /** Wellness Question Id */
            wellness_question_id?: string | null;
            /** Base Wellness Revision */
            base_wellness_revision?: number | null;
        };
        /** AdvisorReply */
        AdvisorReply: {
            /** Id */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "explanation" | "budget" | "clarification" | "profile";
            /** Message */
            message: string;
            /** Context Fingerprint */
            context_fingerprint: string;
            /** Run Id */
            run_id?: string | null;
            proposed_constraints?: components["schemas"]["PackConstraints"] | null;
            /**
             * Can Stream
             * @default false
             */
            can_stream: boolean;
            /** Wellness Question Id */
            wellness_question_id?: string | null;
            proposed_wellness_value?: components["schemas"]["JsonValue"];
        };
        /** AdvisorReplyRequest */
        AdvisorReplyRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Reply Id */
            reply_id: string;
        };
        /** AdvisorTurn */
        AdvisorTurn: {
            /** Id */
            id: string;
            /** Reply Id */
            reply_id: string;
            /** Request Id */
            request_id: string;
            /** User Text */
            user_text: string;
            /**
             * Assistant Text
             * @default
             */
            assistant_text: string;
            /**
             * Status
             * @default streaming
             * @enum {string}
             */
            status: "streaming" | "completed" | "interrupted";
            /** Profile Version */
            profile_version: number;
            /** Run Id */
            run_id: string | null;
            /** Context Fingerprint */
            context_fingerprint: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /** Reason Code */
            reason_code?: string | null;
        };
        /** AllOf */
        AllOf: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "all";
            /** Clauses */
            clauses: (components["schemas"]["Predicate"] | components["schemas"]["AllOf"] | components["schemas"]["AnyOf"])[];
        };
        /** AnswerRequest */
        AnswerRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Question Instance Id */
            question_instance_id: string;
            /** Question Id */
            question_id: string;
            /**
             * Action
             * @enum {string}
             */
            action: "answer" | "unknown" | "decline";
            value?: components["schemas"]["JsonValue"];
        };
        /** AnyOf */
        AnyOf: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "any";
            /** Clauses */
            clauses: (components["schemas"]["Predicate"] | components["schemas"]["AllOf"] | components["schemas"]["AnyOf"])[];
        };
        /** AssessmentSnapshot */
        AssessmentSnapshot: {
            /** Session Id */
            session_id: string;
            profile: components["schemas"]["ProfileState"];
            /**
             * Status
             * @enum {string}
             */
            status: "COLLECTING" | "READY_FOR_DEMO" | "REVIEW_REQUIRED" | "INCOMPLETE";
            next_action: components["schemas"]["AcquisitionDecision"];
            /** Unresolved Safety Fields */
            unresolved_safety_fields?: string[];
            /** Review Reason Codes */
            review_reason_codes?: string[];
        };
        /** CandidateDecision */
        CandidateDecision: {
            /** Candidate Id */
            candidate_id: string;
            /** Score */
            score: number;
            /** Rule Ids */
            rule_ids: string[];
            /** Evidence Ids */
            evidence_ids: string[];
        };
        /** Command */
        Command: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
        };
        /** ConfigSnapshot */
        ConfigSnapshot: {
            /** Filename */
            filename: string;
            /** Version */
            version: string;
            /** Sha256 */
            sha256: string;
            /** Content */
            content: {
                [key: string]: components["schemas"]["JsonValue"];
            };
        };
        /** ConfirmRequest */
        ConfirmRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Proposal Id */
            proposal_id: string;
            /** Edits */
            edits?: {
                [key: string]: components["schemas"]["JsonValue"];
            };
            /** Resolutions */
            resolutions?: {
                [key: string]: "keep_existing" | "use_proposed";
            };
            /**
             * Kind
             * @default correction
             * @enum {string}
             */
            kind: "initial" | "correction" | "life_change";
        };
        /** Copy */
        Copy: {
            /** Zh */
            zh: string;
            /** En */
            en: string;
        };
        /** CreateIntakeRequest */
        CreateIntakeRequest: {
            /** Request Id */
            request_id?: string | null;
        };
        /** CreateSessionRequest */
        CreateSessionRequest: {
            /** Request Id */
            request_id?: string | null;
        };
        /** DailyPlan */
        DailyPlan: {
            /**
             * Schema Version
             * @default 1.0.0
             * @constant
             */
            schema_version: "1.0.0";
            /**
             * Demo Only
             * @default true
             * @constant
             */
            demo_only: true;
            /**
             * Purpose
             * @default assessment_demo_not_for_production
             * @constant
             */
            purpose: "assessment_demo_not_for_production";
            /**
             * Intake Scope
             * @default new_selected_products_only
             * @constant
             */
            intake_scope: "new_selected_products_only";
            /**
             * Days
             * @default 30
             * @constant
             */
            days: 30;
            /**
             * Currency
             * @default CNY
             * @constant
             */
            currency: "CNY";
            /** Catalog Version */
            catalog_version: string;
            /** Ruleset Version */
            ruleset_version: string;
            /** Optimizer Version */
            optimizer_version: string;
            /** Lines */
            lines: components["schemas"]["PlanLine"][];
            /** Ingredient Totals */
            ingredient_totals: components["schemas"]["IngredientTotal"][];
            /** Total Cost Cents */
            total_cost_cents: number;
            /** Total Units Per Day */
            total_units_per_day: number;
        };
        /** DemoSource */
        DemoSource: {
            /** Source Id */
            source_id: string;
            /** Note */
            note: string;
            /**
             * Review Status
             * @default demo_only
             * @constant
             */
            review_status: "demo_only";
        };
        /** DiscardInputRequest */
        DiscardInputRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Call Id */
            call_id: string;
        };
        /** DiscardRequest */
        DiscardRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Input Request Id */
            input_request_id: string;
        };
        /** Domain */
        Domain: {
            /** Id */
            id: string;
            name: components["schemas"]["Copy"];
            /** Purpose */
            purpose: string;
        };
        /** EditRequest */
        EditRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Updates */
            updates?: {
                [key: string]: components["schemas"]["JsonValue"];
            };
            /** Skipped Fields */
            skipped_fields?: {
                [key: string]: "unknown" | "declined";
            };
        };
        /** ExtractProfileRequest */
        ExtractProfileRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Text */
            text: string;
            /** Question Instance Id */
            question_instance_id?: string | null;
        };
        /** ExtractionResponse */
        ExtractionResponse: {
            /** Accepted */
            accepted: boolean;
            /** Reason Code */
            reason_code: string;
            /** Message */
            message: string;
            /** Fallback Mode */
            fallback_mode?: "structured_input" | null;
            call: components["schemas"]["LLMCallRef"];
            session: components["schemas"]["SessionView"];
        };
        /** GenerationResponse */
        GenerationResponse: {
            session: components["schemas"]["SessionView"];
            run: components["schemas"]["RecommendationRun"];
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /** InformationRelation */
        InformationRelation: {
            /** Flag */
            flag: string;
            /** Details */
            details: string[];
            /**
             * Absent Value
             * @default none
             */
            absent_value: string;
        };
        /** IngredientTotal */
        IngredientTotal: {
            /** Ingredient Id */
            ingredient_id: string;
            /** Name */
            name: string;
            /** Chemical Form */
            chemical_form: string;
            /**
             * Unit
             * @enum {string}
             */
            unit: "mg" | "mcg" | "g";
            /** Amount Per Day */
            amount_per_day: string;
        };
        /** InputReview */
        InputReview: {
            /** Call Id */
            call_id: string;
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /**
             * Status
             * @enum {string}
             */
            status: "processing" | "fallback";
            /** Reason Code */
            reason_code: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            previous_question?: components["schemas"]["ActiveQuestion"] | null;
        };
        /** IntakeCommand */
        IntakeCommand: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
        };
        /** IntakeConfig */
        IntakeConfig: {
            /** Version */
            version: string;
            /**
             * Demo Only
             * @default true
             * @constant
             */
            demo_only: true;
            /**
             * Max Unclear Answers
             * @default 2
             * @constant
             */
            max_unclear_answers: 2;
            /** Domains */
            domains: components["schemas"]["Domain"][];
            /** Fields */
            fields: components["schemas"]["IntakeField"][];
            /** Questions */
            questions: components["schemas"]["Question"][];
            /** Rules */
            rules: components["schemas"]["Rule"][];
            /** Sources */
            sources: {
                [key: string]: string;
            }[];
            /** Product Labels */
            product_labels: {
                [key: string]: components["schemas"]["Copy"];
            };
            policy: components["schemas"]["Copy"];
            /** Relationships */
            relationships?: components["schemas"]["InformationRelation"][];
        };
        /** IntakeField */
        IntakeField: {
            /** Id */
            id: string;
            /** Label */
            label: string;
            /**
             * Value Type
             * @enum {string}
             */
            value_type: "integer" | "number" | "boolean" | "enum" | "enum_list" | "string_list";
            /** Options */
            options?: {
                [key: string]: string;
            };
            /** Minimum */
            minimum?: number | null;
            /** Maximum */
            maximum?: number | null;
            /**
             * Min Items
             * @default 0
             */
            min_items: number;
            /** Max Items */
            max_items?: number | null;
            /**
             * Safety Critical
             * @default false
             */
            safety_critical: boolean;
            /** Purpose */
            purpose: string;
            /** Domain */
            domain: string;
            /** Label En */
            label_en: string;
            /** Options En */
            options_en?: {
                [key: string]: string;
            };
            /** Unit */
            unit?: string | null;
        };
        /** IntakeQuestion */
        IntakeQuestion: {
            /** Id */
            id: string;
            text: components["schemas"]["Copy"];
            /** Field Ids */
            field_ids: string[];
            /**
             * Clarification
             * @default false
             */
            clarification: boolean;
        };
        /** IntakeView */
        IntakeView: {
            /** Id */
            id: string;
            profile: components["schemas"]["ProfileState"];
            question: components["schemas"]["IntakeQuestion"] | null;
            /** Attempts */
            attempts: {
                [key: string]: number;
            };
            /** Skipped */
            skipped: {
                [key: string]: string;
            };
            /** Turns */
            turns: components["schemas"]["Turn"][];
            pending_input: components["schemas"]["PendingInput"] | null;
            plan: components["schemas"]["Plan"] | null;
            /** History */
            history: components["schemas"]["Plan"][];
            /** Missing Fields */
            missing_fields: string[];
            /**
             * Status
             * @enum {string}
             */
            status: "collecting" | "ready" | "insufficient" | "review";
            /** Configuration Changed */
            configuration_changed: boolean;
            config: components["schemas"]["IntakeConfig"];
            /** Provider */
            provider: string;
        };
        JsonValue: unknown;
        /** LLMCallRef */
        LLMCallRef: {
            /** Call Id */
            call_id: string;
            /** Provider */
            provider: string;
            /** Model */
            model?: string | null;
            /** Prompt Version */
            prompt_version: string;
            /** Base Profile Version */
            base_profile_version: number;
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "in_progress" | "completed" | "proposed" | "invalid_output" | "timeout" | "stale" | "mock_unmatched" | "provider_error" | "refused" | "incomplete" | "not_configured" | "empty" | "cancelled";
            /** Requested Model */
            requested_model?: string | null;
            /** Prompt Sha256 */
            prompt_sha256?: string | null;
            /** Input Sha256 */
            input_sha256?: string | null;
            /** Provider Response Id */
            provider_response_id?: string | null;
            /** Latency Ms */
            latency_ms?: number | null;
            /** Input Tokens */
            input_tokens?: number | null;
            /** Output Tokens */
            output_tokens?: number | null;
            /** Total Tokens */
            total_tokens?: number | null;
            /** Recorded At */
            recorded_at?: string | null;
            /** Reason Code */
            reason_code?: string | null;
        };
        /** MessageRequest */
        MessageRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Text */
            text: string;
            /** Question Id */
            question_id?: string | null;
        };
        /** OptimizeRequest */
        OptimizeRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            constraints: components["schemas"]["PackConstraints"];
        };
        /** PackConstraints */
        PackConstraints: {
            /** Monthly Budget Cents */
            monthly_budget_cents?: number | null;
            /**
             * Max Products
             * @default 4
             */
            max_products: number;
            /** Max Daily Demo Units */
            max_daily_demo_units?: number | null;
        };
        /** PendingInput */
        PendingInput: {
            /** Request Id */
            request_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "processing" | "failed";
            /** Expires At */
            expires_at: string;
            /** Reason Code */
            reason_code?: string | null;
        };
        /** PendingProposal */
        PendingProposal: {
            /** Id */
            id: string;
            update: components["schemas"]["ProposedUpdate"];
            /** Conflicts */
            conflicts?: {
                [key: string]: components["schemas"]["ProposalConflict"];
            };
            /** Quotes */
            quotes?: {
                [key: string]: string;
            };
        };
        /** Plan */
        Plan: {
            /** Id */
            id: string;
            /** Profile Version */
            profile_version: number;
            /** Created At */
            created_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "ready" | "insufficient" | "review";
            summary: components["schemas"]["Copy"];
            /** Insights */
            insights: {
                [key: string]: components["schemas"]["JsonValue"];
            }[];
            /** Products */
            products: {
                [key: string]: components["schemas"]["JsonValue"];
            }[];
            /** Missing Fields */
            missing_fields: string[];
            /** Review Rule Ids */
            review_rule_ids: string[];
            /** Total Cents */
            total_cents: number;
            /** Daily Demo Units */
            daily_demo_units: number;
            /** Exclusions */
            exclusions: {
                [key: string]: string[];
            };
            /** Candidate Decisions */
            candidate_decisions?: {
                [key: string]: components["schemas"]["JsonValue"];
            }[];
            /** Config Version */
            config_version: string;
            /** Config Fingerprint */
            config_fingerprint: string;
            /** Snapshot */
            snapshot?: {
                [key: string]: components["schemas"]["JsonValue"];
            };
        };
        /** PlanExport */
        PlanExport: {
            /**
             * Schema Version
             * @default 1.0.0
             * @constant
             */
            schema_version: "1.0.0";
            /**
             * Purpose
             * @default assessment_demo_not_for_production
             * @constant
             */
            purpose: "assessment_demo_not_for_production";
            run_view: components["schemas"]["RunView"];
        };
        /** PlanLine */
        PlanLine: {
            /** Sku Id */
            sku_id: string;
            /** Sku Version */
            sku_version: string;
            /** Name */
            name: string;
            /**
             * Form
             * @enum {string}
             */
            form: "capsule" | "tablet" | "sachet";
            /** Units Per Day */
            units_per_day: number;
            /** Total Units */
            total_units: number;
            /** Period Cost Cents */
            period_cost_cents: number;
            /** Label Serving Units */
            label_serving_units: number;
            /** Ingredients */
            ingredients: components["schemas"]["SKUIngredient"][];
            source: components["schemas"]["DemoSource"];
            price: components["schemas"]["PriceQuote"];
            quantity_policy: components["schemas"]["QuantityPolicy"];
            /** Covered Candidate Ids */
            covered_candidate_ids: string[];
            /** Rule Ids */
            rule_ids: string[];
            /** Evidence Ids */
            evidence_ids: string[];
            /** Explanations */
            explanations: string[];
        };
        /** Predicate */
        Predicate: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "predicate";
            /** Field */
            field: string;
            /**
             * Operator
             * @enum {string}
             */
            operator: "eq" | "in" | "contains_any" | "empty" | "not_empty" | "lt" | "gte";
            /** @default null */
            value: components["schemas"]["JsonValue"];
        };
        /** PriceQuote */
        PriceQuote: {
            /** Version */
            version: string;
            /**
             * Currency
             * @default CNY
             * @constant
             */
            currency: "CNY";
            /** Amount Cents */
            amount_cents: number;
            /** Basis Units */
            basis_units: number;
            source: components["schemas"]["DemoSource"];
        };
        /** ProfilePatch */
        ProfilePatch: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Updates */
            updates: {
                [key: string]: components["schemas"]["JsonValue"];
            };
            /**
             * Kind
             * @default correction
             * @enum {string}
             */
            kind: "initial" | "correction" | "life_change";
            /** Resolve Input Id */
            resolve_input_id?: string | null;
        };
        /** ProfileState */
        ProfileState: {
            /** Version */
            version: number;
            /** Fields */
            fields?: {
                [key: string]: components["schemas"]["ProfileValue"];
            };
        };
        /** ProfileValue */
        ProfileValue: {
            value?: components["schemas"]["JsonValue"];
            /**
             * Status
             * @default unknown
             * @enum {string}
             */
            status: "unknown" | "known" | "ambiguous" | "conflicted";
            /** Source */
            source?: ("questionnaire" | "free_text" | "user_edit" | "derived") | null;
            /**
             * Confirmed
             * @default false
             */
            confirmed: boolean;
            /** Evidence Ids */
            evidence_ids?: string[];
            /** Updated At */
            updated_at?: string | null;
        };
        /** ProposalConflict */
        ProposalConflict: {
            previous: components["schemas"]["ProfileValue"];
            proposed: components["schemas"]["ProfileValue"];
        };
        /**
         * ProposedUpdate
         * @description LLM output cannot set confirmed or overwrite a profile directly.
         */
        ProposedUpdate: {
            /** Base Profile Version */
            base_profile_version: number;
            /** Evidence Id */
            evidence_id: string;
            /** Fields */
            fields: {
                [key: string]: components["schemas"]["ProfileValue"];
            };
        };
        /** QuantityOption */
        QuantityOption: {
            /** Units Per Day */
            units_per_day: number;
            /** Candidate Ids */
            candidate_ids: string[];
            /** Rationale */
            rationale: string;
        };
        /** QuantityPolicy */
        QuantityPolicy: {
            /** Version */
            version: string;
            source: components["schemas"]["DemoSource"];
            /** Options */
            options: components["schemas"]["QuantityOption"][];
        };
        /** Question */
        Question: {
            /** Id */
            id: string;
            text: components["schemas"]["Copy"];
            /** Targets */
            targets: string[];
            /**
             * Mode
             * @enum {string}
             */
            mode: "required" | "conditional" | "optional" | "opening" | "clarify" | "summary" | "module";
            /** Priority */
            priority: number;
            /** When */
            when?: (components["schemas"]["Predicate"] | components["schemas"]["AllOf"] | components["schemas"]["AnyOf"]) | null;
            /**
             * Enabled
             * @default true
             */
            enabled: boolean;
            /** Source Ids */
            source_ids?: string[];
            /**
             * Note
             * @default
             */
            note: string;
        };
        /** RecommendationRun */
        RecommendationRun: {
            /** Id */
            id: string;
            /** Session Id */
            session_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            profile_snapshot: components["schemas"]["ProfileState"];
            constraints: components["schemas"]["PackConstraints"];
            manifest: components["schemas"]["RunManifest"];
            /** Candidates */
            candidates: components["schemas"]["CandidateDecision"][];
            /** Selected Product Ids */
            selected_product_ids: string[];
            /** Exclusions */
            exclusions?: {
                [key: string]: string[];
            };
            /** Rule Results */
            rule_results?: components["schemas"]["RuleResult"][];
            /** Explanations */
            explanations?: {
                [key: string]: string;
            };
            /** Insight Ids */
            insight_ids?: string[];
            /** Total Monthly Cost Cents */
            total_monthly_cost_cents: number;
            /** Total Daily Demo Units */
            total_daily_demo_units: number;
            daily_plan?: components["schemas"]["DailyPlan"] | null;
            /**
             * Demo Only
             * @default true
             * @constant
             */
            demo_only: true;
        };
        /** RejectProposalRequest */
        RejectProposalRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Proposal Id */
            proposal_id: string;
        };
        /** Rule */
        Rule: {
            /** Id */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "review" | "insight" | "candidate" | "eligibility" | "candidate_hold";
            /** When */
            when: components["schemas"]["Predicate"] | components["schemas"]["AllOf"] | components["schemas"]["AnyOf"];
            message: components["schemas"]["Copy"];
            /** Candidate Id */
            candidate_id?: string | null;
            /**
             * Score
             * @default 1
             */
            score: number;
            /** Source Ids */
            source_ids: string[];
            /**
             * Evidence Status
             * @default simulation_not_approved
             * @constant
             */
            evidence_status: "simulation_not_approved";
        };
        /** RuleResult */
        RuleResult: {
            /** Rule Id */
            rule_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "TRIGGERED" | "NOT_TRIGGERED" | "UNRESOLVED";
            /** Missing Fields */
            missing_fields?: string[];
            /** Evidence Ids */
            evidence_ids?: string[];
        };
        /** RunManifest */
        RunManifest: {
            /**
             * Schema Version
             * @default 1.0.0
             * @constant
             */
            schema_version: "1.0.0";
            /** Code Revision */
            code_revision: string;
            /** Dirty Worktree */
            dirty_worktree: boolean;
            /** Source Sha256 */
            source_sha256?: string | null;
            /** Application Version */
            application_version: string;
            /** Acquisition Policy Version */
            acquisition_policy_version: string;
            /** Config Snapshots */
            config_snapshots: components["schemas"]["ConfigSnapshot"][];
            /** Llm Calls */
            llm_calls?: components["schemas"]["LLMCallRef"][];
        };
        /** RunView */
        RunView: {
            run: components["schemas"]["RecommendationRun"];
            /** Is Current */
            is_current: boolean;
            /** Stale Reasons */
            stale_reasons: string[];
        };
        /** SKUIngredient */
        SKUIngredient: {
            /** Ingredient Id */
            ingredient_id: string;
            /** Name */
            name: string;
            /** Chemical Form */
            chemical_form: string;
            /** Amount Per Unit */
            amount_per_unit: number | string;
            /** Label Amount Per Serving */
            label_amount_per_serving: number | string;
            /**
             * Unit
             * @enum {string}
             */
            unit: "mg" | "mcg" | "g";
        };
        /** SessionView */
        SessionView: {
            assessment: components["schemas"]["AssessmentSnapshot"];
            constraints: components["schemas"]["PackConstraints"];
            active_question: components["schemas"]["ActiveQuestion"] | null;
            pending_proposal: components["schemas"]["PendingProposal"] | null;
            /** Current Run Id */
            current_run_id: string | null;
            /**
             * Configuration Changed
             * @default false
             */
            configuration_changed: boolean;
            input_review?: components["schemas"]["InputReview"] | null;
            advisor_reply?: components["schemas"]["AdvisorReply"] | null;
            /** Advisor Turns */
            advisor_turns?: components["schemas"]["AdvisorTurn"][];
            /** Wellness */
            wellness?: {
                [key: string]: components["schemas"]["JsonValue"];
            };
        };
        /** SkipRequest */
        SkipRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Question Id */
            question_id: string;
            /**
             * Reason
             * @enum {string}
             */
            reason: "declined" | "unknown";
        };
        /** Turn */
        Turn: {
            /** Id */
            id: string;
            /** Text */
            text: string;
            display_text?: components["schemas"]["Copy"] | null;
            reply: components["schemas"]["Copy"];
            /**
             * Status
             * @enum {string}
             */
            status: "processing" | "completed" | "failed" | "discarded";
            /** Saved Fields */
            saved_fields?: string[];
            /** Unresolved Fields */
            unresolved_fields?: string[];
            asked_question?: components["schemas"]["IntakeQuestion"] | null;
            question?: components["schemas"]["IntakeQuestion"] | null;
            /** Created At */
            created_at: string;
            /** Reason Code */
            reason_code?: string | null;
        };
        /** ValidationError */
        ValidationError: {
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
            /** Input */
            input?: unknown;
            /** Context */
            ctx?: Record<string, never>;
        };
        /** WellnessAnswerRequest */
        WellnessAnswerRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Base Wellness Revision */
            base_wellness_revision: number;
            /** Schema Version */
            schema_version: string;
            /** Question Id */
            question_id: string;
            value: components["schemas"]["JsonValue"];
        };
        /** DemoProduct */
        DemoProduct: {
            /** Id */
            id: string;
            /** Sku Version */
            sku_version: string;
            /** Name */
            name: string;
            /**
             * Form
             * @enum {string}
             */
            form: "capsule" | "tablet" | "sachet";
            /** Label Serving Units */
            label_serving_units: number;
            source: components["schemas"]["DemoSource"];
            /** Ingredients */
            ingredients: components["schemas"]["SKUIngredient"][];
            quantity_policy: components["schemas"]["QuantityPolicy"];
            price: components["schemas"]["PriceQuote"];
            /** Suitable Diets */
            suitable_diets: string[];
            /**
             * Active
             * @default true
             */
            active: boolean;
            /**
             * Demo Only
             * @default true
             * @constant
             */
            demo_only: true;
            /** Description */
            description: string;
        };
        /** FieldRegistry */
        FieldRegistry: {
            /** Version */
            version: string;
            /**
             * Demo Only
             * @default true
             * @constant
             */
            demo_only: true;
            /** Fields */
            fields: components["schemas"]["FieldSpec"][];
        };
        /** FieldSpec */
        FieldSpec: {
            /** Id */
            id: string;
            /** Label */
            label: string;
            /**
             * Value Type
             * @enum {string}
             */
            value_type: "integer" | "number" | "boolean" | "enum" | "enum_list" | "string_list";
            /** Options */
            options?: {
                [key: string]: string;
            };
            /**
             * Minimum
             * @default null
             */
            minimum: number | null;
            /**
             * Maximum
             * @default null
             */
            maximum: number | null;
            /**
             * Min Items
             * @default 0
             */
            min_items: number;
            /**
             * Max Items
             * @default null
             */
            max_items: number | null;
            /**
             * Safety Critical
             * @default false
             */
            safety_critical: boolean;
            /** Purpose */
            purpose: string;
        };
        /** ProductCatalog */
        ProductCatalog: {
            /** Version */
            version: string;
            /**
             * Demo Only
             * @default true
             * @constant
             */
            demo_only: true;
            /**
             * Currency
             * @default CNY
             * @constant
             */
            currency: "CNY";
            /** Products */
            products: components["schemas"]["DemoProduct"][];
        };
        /** QuestionBank */
        QuestionBank: {
            /** Version */
            version: string;
            /**
             * Demo Only
             * @default true
             * @constant
             */
            demo_only: true;
            /**
             * Max Clarifications Per Field
             * @default 2
             */
            max_clarifications_per_field: number;
            /** Questions */
            questions: components["schemas"]["QuestionSpec"][];
        };
        /** QuestionSpec */
        QuestionSpec: {
            /** Id */
            id: string;
            /** Feature Id */
            feature_id: string;
            /** Canonical Question */
            canonical_question: string;
            /**
             * Input Type
             * @enum {string}
             */
            input_type: "single_choice" | "multi_choice" | "number" | "boolean" | "string_list";
            /** Help Text */
            help_text: string;
            /**
             * Burden
             * @default low
             * @enum {string}
             */
            burden: "low" | "medium";
            /**
             * Ask When
             * @default null
             */
            ask_when: (components["schemas"]["Predicate"] | components["schemas"]["AllOf"] | components["schemas"]["AnyOf"]) | null;
            /** Clarification Templates */
            clarification_templates: string[];
            /**
             * Allow Unknown
             * @default true
             * @constant
             */
            allow_unknown: true;
            /**
             * Allow Decline
             * @default true
             * @constant
             */
            allow_decline: true;
        };
        /** FrontendConfig */
        FrontendConfig: {
            fields: components["schemas"]["FieldRegistry"];
            questions: components["schemas"]["QuestionBank"];
            catalog: components["schemas"]["ProductCatalog"];
            /** Config Fingerprint */
            config_fingerprint: string;
        };
        /** Health */
        Health: {
            /** Status */
            status: string;
            /** Stage */
            stage: number;
            /** Release */
            release: string;
            /** Version */
            version: string;
            /** Demo Only */
            demo_only: boolean;
            /** Llm Enabled */
            llm_enabled: boolean;
            /** Language Provider */
            language_provider: string;
            /** Model */
            model: string | null;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    configuration_api_demo2_config_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    create_api_demo2_sessions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["CreateIntakeRequest"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_api_demo2_sessions__session_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    message_api_demo2_sessions__session_id__messages_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MessageRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    edit_api_demo2_sessions__session_id__profile_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EditRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    skip_api_demo2_sessions__session_id__skip_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SkipRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    discard_api_demo2_sessions__session_id__discard_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DiscardRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    generate_api_demo2_sessions__session_id__plan_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["IntakeCommand"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    continue_latest_api_demo2_sessions__session_id__continue_latest_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["IntakeCommand"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    export_api_demo2_sessions__session_id__plans__plan_id__export_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
                plan_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    health_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    configuration_api_config_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    create_session_api_sessions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["CreateSessionRequest"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_session_api_sessions__session_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    answer_wellness_api_sessions__session_id__wellness_answers_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WellnessAnswerRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    patch_profile_api_sessions__session_id__profile_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProfilePatch"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    confirm_profile_api_sessions__session_id__profile_confirm_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    extract_profile_api_sessions__session_id__extract_profile_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExtractProfileRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtractionResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    advisor_message_api_sessions__session_id__advisor_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdvisorMessageRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    advisor_confirm_api_sessions__session_id__advisor_confirm_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdvisorReplyRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GenerationResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    advisor_dismiss_api_sessions__session_id__advisor_dismiss_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdvisorReplyRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    advisor_stream_api_sessions__session_id__advisor_stream_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdvisorReplyRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    cancel_answer_api_sessions__session_id__advisor_stream_cancel_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdvisorReplyRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reject_profile_api_sessions__session_id__profile_reject_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RejectProposalRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    discard_input_api_sessions__session_id__extract_profile_discard_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DiscardInputRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    answer_api_sessions__session_id__answers_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AnswerRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    stop_api_sessions__session_id__stop_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Command"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    resume_api_sessions__session_id__resume_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Command"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    recommend_api_sessions__session_id__recommendations_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Command"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GenerationResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    optimize_api_sessions__session_id__optimize_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OptimizeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GenerationResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    runs_api_sessions__session_id__runs_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RunView"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    export_plan_api_sessions__session_id__runs__run_id__plan_get: {
        parameters: {
            query?: {
                format?: "json" | "csv";
            };
            header?: never;
            path: {
                session_id: string;
                run_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanExport"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    audit_api_sessions__session_id__audit_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
}
