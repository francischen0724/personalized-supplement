export interface paths {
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
    "/api/sessions/{session_id}/label-confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm Label */
        post: operations["confirm_label_api_sessions__session_id__label_confirm_post"];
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
    "/api/sessions/{session_id}/transcribe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Transcribe
         * @description Voice button: audio in the request body, text out. Nothing is saved.
         */
        post: operations["transcribe_api_sessions__session_id__transcribe_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/label-scan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Label Scan
         * @description Read a supplement label photo for display. Nothing is saved or calculated.
         */
        post: operations["label_scan_api_sessions__session_id__label_scan_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/speech": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Speech
         * @description Read an Advisor reply aloud: MP3 out, nothing saved.
         */
        post: operations["speech_api_sessions__session_id__speech_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/wellness/decline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Decline Wellness */
        post: operations["decline_wellness_api_sessions__session_id__wellness_decline_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/wellness/style": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Wellness Style */
        post: operations["wellness_style_api_sessions__session_id__wellness_style_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/wellness/refine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Wellness Refine */
        post: operations["wellness_refine_api_sessions__session_id__wellness_refine_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/advisor/resolve-conflicts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Advisor Resolve Conflicts */
        post: operations["advisor_resolve_conflicts_api_sessions__session_id__advisor_resolve_conflicts_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sessions/{session_id}/advisor/undo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Advisor Undo */
        post: operations["advisor_undo_api_sessions__session_id__advisor_undo_post"];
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
            /**
             * Wellness Batch
             * @default false
             */
            wellness_batch: boolean;
            /** Cart Run Id */
            cart_run_id?: string | null;
            /** Cart Added */
            cart_added?: string[];
            /** Cart Skipped */
            cart_skipped?: string[];
        };
        /** AdvisorReply */
        AdvisorReply: {
            /** Id */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "explanation" | "budget" | "clarification" | "profile" | "cart";
            /** Message */
            message: string;
            /** Context Fingerprint */
            context_fingerprint: string;
            /** Run Id */
            run_id?: string | null;
            proposed_constraints?: components["schemas"]["PackConstraints"] | null;
            proposed_cart?: components["schemas"]["CartProposal"] | null;
            /** Cart Item Names */
            cart_item_names?: string[] | null;
            /**
             * Can Stream
             * @default false
             */
            can_stream: boolean;
            /** Wellness Question Id */
            wellness_question_id?: string | null;
            proposed_wellness_value?: components["schemas"]["JsonValue"];
            /** Wellness Conflicts */
            wellness_conflicts?: components["schemas"]["WellnessConflict"][];
            /** Intake Outcome */
            intake_outcome?: {
                [key: string]: components["schemas"]["JsonValue"];
            } | null;
            /** Wellness Changes */
            wellness_changes?: components["schemas"]["WellnessConflict"][];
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
        /**
         * CartProposal
         * @description Cart changes asked for in chat. The cart is a browser-side purchase choice; the
         *     user applies these with one tap, and nothing on the server changes.
         */
        CartProposal: {
            /** Remove */
            remove?: string[];
            /** Restore */
            restore?: string[];
            /** Quantity */
            quantity?: {
                [key: string]: number;
            };
            /** Days */
            days?: (30 | 60 | 90) | null;
            /** Names */
            names?: {
                [key: string]: string;
            };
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
        /** ConfirmedLabel */
        ConfirmedLabel: {
            /** Name */
            name: string;
            /** Ingredients */
            ingredients: string[];
            /** Ingredient Ids */
            ingredient_ids?: string[];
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
        /** IntakeStyleRequest */
        IntakeStyleRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Style */
            style: string;
        };
        /** IntakeTopicRequest */
        IntakeTopicRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Topic */
            topic?: string | null;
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
        /** LabelConfirmation */
        LabelConfirmation: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Name */
            name: string;
            /** Ingredients */
            ingredients: string[];
        };
        /** LabelExtraction */
        LabelExtraction: {
            /** Readable */
            readable: boolean;
            /** Product Name */
            product_name: string | null;
            /** Brand */
            brand: string | null;
            /** Form */
            form: ("tablet" | "capsule" | "softgel" | "powder" | "liquid" | "gummy" | "sachet" | "other") | null;
            serving: components["schemas"]["LabelServing"];
            /** Servings Per Container */
            servings_per_container: string | null;
            /** Suggested Use */
            suggested_use: string | null;
            /** Ingredients */
            ingredients: components["schemas"]["LabelIngredient"][];
            /** Notes */
            notes: string | null;
        };
        /** LabelIngredient */
        LabelIngredient: {
            /** Name */
            name: string;
            /** Amount */
            amount: string | null;
            /** Unit */
            unit: ("mg" | "µg" | "g" | "IU" | "mL" | "CFU" | "other") | null;
            /** Daily Value Percent */
            daily_value_percent: string | null;
            /**
             * Confidence
             * @enum {string}
             */
            confidence: "clear" | "check";
        };
        /**
         * LabelScanView
         * @description What a label photo says, plus the demo products that share each ingredient.
         */
        LabelScanView: {
            extraction: components["schemas"]["LabelExtraction"];
            /** Matches */
            matches: string[][];
            /** Best Product Id */
            best_product_id?: string | null;
            /** Provider */
            provider: string;
            /** Model */
            model?: string | null;
        };
        /** LabelServing */
        LabelServing: {
            /** Amount */
            amount: string | null;
            /** Unit */
            unit: string | null;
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
            /** Labels */
            labels?: components["schemas"]["ConfirmedLabel"][];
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
        /**
         * SpeechRequest
         * @description Read-aloud: the Advisor text to speak. Nothing is saved.
         */
        SpeechRequest: {
            /** Text */
            text: string;
        };
        /**
         * TranscriptView
         * @description Text from the voice button; it fills the input box and nothing is saved.
         */
        TranscriptView: {
            /** Text */
            text: string;
            /** Provider */
            provider: string;
            /** Model */
            model?: string | null;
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
        /**
         * WellnessConflict
         * @description A grouped-intake answer that differs from the saved one and needs the user's choice.
         */
        WellnessConflict: {
            /** Question Id */
            question_id: string;
            value: components["schemas"]["JsonValue"];
            previous: components["schemas"]["JsonValue"];
        };
        /** WellnessConflictRequest */
        WellnessConflictRequest: {
            /** Request Id */
            request_id: string;
            /** Base Profile Version */
            base_profile_version: number;
            /** Reply Id */
            reply_id: string;
            /** Accept */
            accept?: string[];
        };
        /** WellnessDeclineRequest */
        WellnessDeclineRequest: {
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
            /**
             * Transcription Provider
             * @default null
             */
            transcription_provider: string | null;
            /**
             * Transcription Model
             * @default null
             */
            transcription_model: string | null;
            /**
             * Speech Provider
             * @default null
             */
            speech_provider: string | null;
            /**
             * Speech Model
             * @default null
             */
            speech_model: string | null;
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
    confirm_label_api_sessions__session_id__label_confirm_post: {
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
                "application/json": components["schemas"]["LabelConfirmation"];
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
                    "application/json": components["schemas"]["GenerationResponse"] | components["schemas"]["SessionView"];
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
    transcribe_api_sessions__session_id__transcribe_post: {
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
                    "application/json": components["schemas"]["TranscriptView"];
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
    label_scan_api_sessions__session_id__label_scan_post: {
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
                    "application/json": components["schemas"]["LabelScanView"];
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
    speech_api_sessions__session_id__speech_post: {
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
                "application/json": components["schemas"]["SpeechRequest"];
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
    decline_wellness_api_sessions__session_id__wellness_decline_post: {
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
                "application/json": components["schemas"]["WellnessDeclineRequest"];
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
    wellness_style_api_sessions__session_id__wellness_style_post: {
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
                "application/json": components["schemas"]["IntakeStyleRequest"];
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
    wellness_refine_api_sessions__session_id__wellness_refine_post: {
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
                "application/json": components["schemas"]["IntakeTopicRequest"];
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
    advisor_resolve_conflicts_api_sessions__session_id__advisor_resolve_conflicts_post: {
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
                "application/json": components["schemas"]["WellnessConflictRequest"];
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
    advisor_undo_api_sessions__session_id__advisor_undo_post: {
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
