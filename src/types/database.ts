export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          account_name: string | null
          account_type: string | null
          created_at: string
          current_balance: number
          family_id: string
          id: string
          institution_name: string | null
          last_synced_at: string | null
          owner_member_id: string | null
          pending_payment_credit: number
          plaid_account_id: string | null
          plaid_item_id: string | null
          simplefin_account_id: string | null
          simplefin_connection_id: string | null
          source: string
          teller_account_id: string | null
          teller_enrollment_id: string | null
        }
        Insert: {
          account_name?: string | null
          account_type?: string | null
          created_at?: string
          current_balance?: number
          family_id: string
          id?: string
          institution_name?: string | null
          last_synced_at?: string | null
          owner_member_id?: string | null
          pending_payment_credit?: number
          plaid_account_id?: string | null
          plaid_item_id?: string | null
          simplefin_account_id?: string | null
          simplefin_connection_id?: string | null
          source?: string
          teller_account_id?: string | null
          teller_enrollment_id?: string | null
        }
        Update: {
          account_name?: string | null
          account_type?: string | null
          created_at?: string
          current_balance?: number
          family_id?: string
          id?: string
          institution_name?: string | null
          last_synced_at?: string | null
          owner_member_id?: string | null
          pending_payment_credit?: number
          plaid_account_id?: string | null
          plaid_item_id?: string | null
          simplefin_account_id?: string | null
          simplefin_connection_id?: string | null
          source?: string
          teller_account_id?: string | null
          teller_enrollment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_owner_member_id_fkey"
            columns: ["owner_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_plaid_item_id_fkey"
            columns: ["plaid_item_id"]
            isOneToOne: false
            referencedRelation: "plaid_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_simplefin_connection_id_fkey"
            columns: ["simplefin_connection_id"]
            isOneToOne: false
            referencedRelation: "simplefin_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_teller_enrollment_id_fkey"
            columns: ["teller_enrollment_id"]
            isOneToOne: false
            referencedRelation: "teller_enrollments"
            referencedColumns: ["id"]
          },
        ]
      }
      auto_organize_lines: {
        Row: {
          amount: number
          auto_organize_id: string
          bucket_id: string
          id: string
          sort_order: number
        }
        Insert: {
          amount: number
          auto_organize_id: string
          bucket_id: string
          id?: string
          sort_order: number
        }
        Update: {
          amount?: number
          auto_organize_id?: string
          bucket_id?: string
          id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "auto_organize_lines_auto_organize_id_fkey"
            columns: ["auto_organize_id"]
            isOneToOne: false
            referencedRelation: "auto_organizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auto_organize_lines_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      auto_organize_runs: {
        Row: {
          auto_organize_id: string
          created_at: string
          error_message: string | null
          family_id: string
          id: string
          run_on: string
          status: string
          trigger: string
          triggered_by_member_id: string | null
        }
        Insert: {
          auto_organize_id: string
          created_at?: string
          error_message?: string | null
          family_id: string
          id?: string
          run_on: string
          status: string
          trigger: string
          triggered_by_member_id?: string | null
        }
        Update: {
          auto_organize_id?: string
          created_at?: string
          error_message?: string | null
          family_id?: string
          id?: string
          run_on?: string
          status?: string
          trigger?: string
          triggered_by_member_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "auto_organize_runs_auto_organize_id_fkey"
            columns: ["auto_organize_id"]
            isOneToOne: false
            referencedRelation: "auto_organizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auto_organize_runs_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auto_organize_runs_triggered_by_member_id_fkey"
            columns: ["triggered_by_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      auto_organizes: {
        Row: {
          auto_organize_kind: string
          auto_organize_type: string
          created_at: string
          created_by_member_id: string | null
          days_of_month: number[] | null
          destination_bucket_id: string | null
          family_id: string
          id: string
          interval_count: number | null
          interval_unit: string | null
          name: string | null
          owner_member_id: string | null
          paused: boolean
          start_date: string | null
          updated_at: string
        }
        Insert: {
          auto_organize_kind?: string
          auto_organize_type: string
          created_at?: string
          created_by_member_id?: string | null
          days_of_month?: number[] | null
          destination_bucket_id?: string | null
          family_id: string
          id?: string
          interval_count?: number | null
          interval_unit?: string | null
          name?: string | null
          owner_member_id?: string | null
          paused?: boolean
          start_date?: string | null
          updated_at?: string
        }
        Update: {
          auto_organize_kind?: string
          auto_organize_type?: string
          created_at?: string
          created_by_member_id?: string | null
          days_of_month?: number[] | null
          destination_bucket_id?: string | null
          family_id?: string
          id?: string
          interval_count?: number | null
          interval_unit?: string | null
          name?: string | null
          owner_member_id?: string | null
          paused?: boolean
          start_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "auto_organizes_created_by_member_id_fkey"
            columns: ["created_by_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auto_organizes_destination_bucket_id_fkey"
            columns: ["destination_bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auto_organizes_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auto_organizes_owner_member_id_fkey"
            columns: ["owner_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      bitcoin_entries: {
        Row: {
          btc_amount: number
          child_member_id: string
          created_at: string
          family_id: string
          id: string
          purchased_on: string
          updated_at: string
          usd_amount: number
        }
        Insert: {
          btc_amount: number
          child_member_id: string
          created_at?: string
          family_id: string
          id?: string
          purchased_on: string
          updated_at?: string
          usd_amount: number
        }
        Update: {
          btc_amount?: number
          child_member_id?: string
          created_at?: string
          family_id?: string
          id?: string
          purchased_on?: string
          updated_at?: string
          usd_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "bitcoin_entries_child_member_id_fkey"
            columns: ["child_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bitcoin_entries_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      buckets: {
        Row: {
          allocated_amount: number
          created_at: string
          display_order: number
          family_id: string
          id: string
          name: string
          notes: string | null
          owner_member_id: string | null
        }
        Insert: {
          allocated_amount?: number
          created_at?: string
          display_order?: number
          family_id: string
          id?: string
          name: string
          notes?: string | null
          owner_member_id?: string | null
        }
        Update: {
          allocated_amount?: number
          created_at?: string
          display_order?: number
          family_id?: string
          id?: string
          name?: string
          notes?: string | null
          owner_member_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "buckets_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "buckets_owner_member_id_fkey"
            columns: ["owner_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_errors: {
        Row: {
          app_version: string | null
          browser: string | null
          count: number
          day: string
          fingerprint: string
          kind: string
          message: string
          route: string | null
          stack: string | null
        }
        Insert: {
          app_version?: string | null
          browser?: string | null
          count?: number
          day?: string
          fingerprint: string
          kind: string
          message: string
          route?: string | null
          stack?: string | null
        }
        Update: {
          app_version?: string | null
          browser?: string | null
          count?: number
          day?: string
          fingerprint?: string
          kind?: string
          message?: string
          route?: string | null
          stack?: string | null
        }
        Relationships: []
      }
      families: {
        Row: {
          auto_organize_run_hour: number
          created_at: string
          demo_expires_at: string | null
          id: string
          join_code: string
          name: string
          plan: string
          timezone: string
        }
        Insert: {
          auto_organize_run_hour?: number
          created_at?: string
          demo_expires_at?: string | null
          id?: string
          join_code: string
          name: string
          plan?: string
          timezone?: string
        }
        Update: {
          auto_organize_run_hour?: number
          created_at?: string
          demo_expires_at?: string | null
          id?: string
          join_code?: string
          name?: string
          plan?: string
          timezone?: string
        }
        Relationships: []
      }
      family_members: {
        Row: {
          avatar_url: string | null
          created_at: string
          family_id: string
          id: string
          is_account_owner: boolean
          name: string
          pin_failed_attempts: number
          pin_hash: string | null
          pin_locked: boolean
          pin_set_at: string | null
          role: string
          user_id: string | null
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          family_id: string
          id?: string
          is_account_owner?: boolean
          name: string
          pin_failed_attempts?: number
          pin_hash?: string | null
          pin_locked?: boolean
          pin_set_at?: string | null
          role: string
          user_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          family_id?: string
          id?: string
          is_account_owner?: boolean
          name?: string
          pin_failed_attempts?: number
          pin_hash?: string | null
          pin_locked?: boolean
          pin_set_at?: string | null
          role?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "family_members_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          created_at: string
          enabled: boolean
          family_id: string
          id: string
          key: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          family_id: string
          id?: string
          key: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          family_id?: string
          id?: string
          key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_flags_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_budget_items: {
        Row: {
          add_tax: boolean
          created_at: string
          family_id: string
          id: string
          name: string
          person_id: string
          price_cents: number | null
          sort_order: number
          status: string
          tag: string | null
          updated_at: string
        }
        Insert: {
          add_tax?: boolean
          created_at?: string
          family_id: string
          id?: string
          name: string
          person_id: string
          price_cents?: number | null
          sort_order?: number
          status?: string
          tag?: string | null
          updated_at?: string
        }
        Update: {
          add_tax?: boolean
          created_at?: string
          family_id?: string
          id?: string
          name?: string
          person_id?: string
          price_cents?: number | null
          sort_order?: number
          status?: string
          tag?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_budget_items_person_family_fk"
            columns: ["person_id", "family_id"]
            isOneToOne: false
            referencedRelation: "gift_budget_people"
            referencedColumns: ["id", "family_id"]
          },
        ]
      }
      gift_budget_people: {
        Row: {
          budget_cents: number
          budget_id: string
          created_at: string
          family_id: string
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          budget_cents?: number
          budget_id: string
          created_at?: string
          family_id: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          budget_cents?: number
          budget_id?: string
          created_at?: string
          family_id?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_budget_people_budget_family_fk"
            columns: ["budget_id", "family_id"]
            isOneToOne: false
            referencedRelation: "gift_budgets"
            referencedColumns: ["id", "family_id"]
          },
        ]
      }
      gift_budgets: {
        Row: {
          bucket_id: string | null
          created_at: string
          family_id: string
          id: string
          name: string
          sales_tax_percent: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          bucket_id?: string | null
          created_at?: string
          family_id: string
          id?: string
          name: string
          sales_tax_percent?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          bucket_id?: string | null
          created_at?: string
          family_id?: string
          id?: string
          name?: string
          sales_tax_percent?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_budgets_bucket_same_family_fk"
            columns: ["bucket_id", "family_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id", "family_id"]
          },
          {
            foreignKeyName: "gift_budgets_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      member_bank_order: {
        Row: {
          display_order: number
          institution_key: string
          member_id: string
        }
        Insert: {
          display_order: number
          institution_key: string
          member_id: string
        }
        Update: {
          display_order?: number
          institution_key?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_bank_order_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_bucket_groups: {
        Row: {
          created_at: string
          display_order: number
          id: string
          is_ungrouped: boolean
          member_id: string
          name: string | null
        }
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          is_ungrouped?: boolean
          member_id: string
          name?: string | null
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          is_ungrouped?: boolean
          member_id?: string
          name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_bucket_groups_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_bucket_order: {
        Row: {
          bucket_id: string
          display_order: number
          group_id: string | null
          member_id: string
        }
        Insert: {
          bucket_id: string
          display_order: number
          group_id?: string | null
          member_id: string
        }
        Update: {
          bucket_id?: string
          display_order?: number
          group_id?: string | null
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_bucket_order_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_bucket_order_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "member_bucket_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_bucket_order_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      member_passkeys: {
        Row: {
          counter: number
          created_at: string
          credential_id: string
          device_label: string | null
          family_id: string
          id: string
          last_used_at: string | null
          member_id: string
          public_key: string
          transports: string[] | null
        }
        Insert: {
          counter?: number
          created_at?: string
          credential_id: string
          device_label?: string | null
          family_id: string
          id?: string
          last_used_at?: string | null
          member_id: string
          public_key: string
          transports?: string[] | null
        }
        Update: {
          counter?: number
          created_at?: string
          credential_id?: string
          device_label?: string | null
          family_id?: string
          id?: string
          last_used_at?: string | null
          member_id?: string
          public_key?: string
          transports?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "member_passkeys_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_passkeys_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      plaid_account_signals: {
        Row: {
          account_id: string
          family_id: string
          observed_at: string
          signals: Json
        }
        Insert: {
          account_id: string
          family_id: string
          observed_at?: string
          signals: Json
        }
        Update: {
          account_id?: string
          family_id?: string
          observed_at?: string
          signals?: Json
        }
        Relationships: [
          {
            foreignKeyName: "plaid_account_signals_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plaid_account_signals_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      plaid_events: {
        Row: {
          created_at: string
          family_id: string | null
          id: string
          payload: Json
          plaid_item_id: string | null
          webhook_code: string
          webhook_type: string
        }
        Insert: {
          created_at?: string
          family_id?: string | null
          id?: string
          payload: Json
          plaid_item_id?: string | null
          webhook_code: string
          webhook_type: string
        }
        Update: {
          created_at?: string
          family_id?: string | null
          id?: string
          payload?: Json
          plaid_item_id?: string | null
          webhook_code?: string
          webhook_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "plaid_events_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plaid_events_plaid_item_id_fkey"
            columns: ["plaid_item_id"]
            isOneToOne: false
            referencedRelation: "plaid_items"
            referencedColumns: ["id"]
          },
        ]
      }
      plaid_items: {
        Row: {
          access_token: string
          created_at: string
          family_id: string
          id: string
          institution_id: string | null
          institution_name: string | null
          item_id: string
          last_synced_at: string | null
          refresh_claimed_at: string | null
          status: string
          webhook_configured_at: string | null
        }
        Insert: {
          access_token: string
          created_at?: string
          family_id: string
          id?: string
          institution_id?: string | null
          institution_name?: string | null
          item_id: string
          last_synced_at?: string | null
          refresh_claimed_at?: string | null
          status?: string
          webhook_configured_at?: string | null
        }
        Update: {
          access_token?: string
          created_at?: string
          family_id?: string
          id?: string
          institution_id?: string | null
          institution_name?: string | null
          item_id?: string
          last_synced_at?: string | null
          refresh_claimed_at?: string | null
          status?: string
          webhook_configured_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plaid_items_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_draft_lines: {
        Row: {
          amount_cents: number | null
          family_id: string
          line_id: string
          percent_bp: number | null
          plan_id: string
          unit: string
          updated_at: string
        }
        Insert: {
          amount_cents?: number | null
          family_id: string
          line_id: string
          percent_bp?: number | null
          plan_id: string
          unit: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number | null
          family_id?: string
          line_id?: string
          percent_bp?: number | null
          plan_id?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_draft_lines_line_plan_fk"
            columns: ["line_id", "plan_id"]
            isOneToOne: true
            referencedRelation: "plan_lines"
            referencedColumns: ["id", "plan_id"]
          },
          {
            foreignKeyName: "plan_draft_lines_plan_family_fk"
            columns: ["plan_id", "family_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id", "family_id"]
          },
        ]
      }
      plan_lines: {
        Row: {
          amount_cents: number | null
          bucket_id: string | null
          created_at: string
          family_id: string
          id: string
          name: string | null
          notes: string | null
          paid_by: string | null
          percent_bp: number | null
          plan_id: string
          section: string
          sort_order: number
          unit: string
          updated_at: string
        }
        Insert: {
          amount_cents?: number | null
          bucket_id?: string | null
          created_at?: string
          family_id: string
          id?: string
          name?: string | null
          notes?: string | null
          paid_by?: string | null
          percent_bp?: number | null
          plan_id: string
          section: string
          sort_order?: number
          unit: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number | null
          bucket_id?: string | null
          created_at?: string
          family_id?: string
          id?: string
          name?: string | null
          notes?: string | null
          paid_by?: string | null
          percent_bp?: number | null
          plan_id?: string
          section?: string
          sort_order?: number
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_lines_bucket_same_family_fk"
            columns: ["bucket_id", "family_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id", "family_id"]
          },
          {
            foreignKeyName: "plan_lines_plan_family_fk"
            columns: ["plan_id", "family_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id", "family_id"]
          },
        ]
      }
      plans: {
        Row: {
          auto_organize_id: string | null
          created_at: string
          draft_started_at: string | null
          family_id: string
          id: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          auto_organize_id?: string | null
          created_at?: string
          draft_started_at?: string | null
          family_id: string
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          auto_organize_id?: string | null
          created_at?: string
          draft_started_at?: string | null
          family_id?: string
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plans_rule_same_family_fk"
            columns: ["auto_organize_id", "family_id"]
            isOneToOne: true
            referencedRelation: "auto_organizes"
            referencedColumns: ["id", "family_id"]
          },
          {
            foreignKeyName: "plans_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: true
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_hits: {
        Row: {
          created_at: string
          limit_key: string
        }
        Insert: {
          created_at?: string
          limit_key: string
        }
        Update: {
          created_at?: string
          limit_key?: string
        }
        Relationships: []
      }
      rate_limit_rules: {
        Row: {
          endpoint: string
          max_hits: number
          window_seconds: number
        }
        Insert: {
          endpoint: string
          max_hits: number
          window_seconds: number
        }
        Update: {
          endpoint?: string
          max_hits?: number
          window_seconds?: number
        }
        Relationships: []
      }
      simplefin_connections: {
        Row: {
          access_url: string
          created_at: string
          family_id: string
          id: string
          last_synced_at: string | null
          refresh_claimed_at: string | null
          status: string
        }
        Insert: {
          access_url: string
          created_at?: string
          family_id: string
          id?: string
          last_synced_at?: string | null
          refresh_claimed_at?: string | null
          status?: string
        }
        Update: {
          access_url?: string
          created_at?: string
          family_id?: string
          id?: string
          last_synced_at?: string | null
          refresh_claimed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "simplefin_connections_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      teller_enrollments: {
        Row: {
          access_token: string
          created_at: string
          enrollment_id: string
          family_id: string
          id: string
          institution_id: string | null
          institution_name: string | null
          last_synced_at: string | null
          refresh_claimed_at: string | null
          status: string
        }
        Insert: {
          access_token: string
          created_at?: string
          enrollment_id: string
          family_id: string
          id?: string
          institution_id?: string | null
          institution_name?: string | null
          last_synced_at?: string | null
          refresh_claimed_at?: string | null
          status?: string
        }
        Update: {
          access_token?: string
          created_at?: string
          enrollment_id?: string
          family_id?: string
          id?: string
          institution_id?: string | null
          institution_name?: string | null
          last_synced_at?: string | null
          refresh_claimed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "teller_enrollments_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      teller_events: {
        Row: {
          account_id: string | null
          created_at: string
          event_type: string
          family_id: string
          id: string
          payload: Json
          processed_at: string | null
        }
        Insert: {
          account_id?: string | null
          created_at?: string
          event_type: string
          family_id: string
          id?: string
          payload: Json
          processed_at?: string | null
        }
        Update: {
          account_id?: string | null
          created_at?: string
          event_type?: string
          family_id?: string
          id?: string
          payload?: Json
          processed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teller_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teller_events_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          auto_organize_run_id: string | null
          created_at: string
          family_id: string
          float_balance_after: number | null
          float_balance_before: number | null
          from_bucket_balance_after: number | null
          from_bucket_balance_before: number | null
          from_bucket_id: string | null
          from_bucket_name: string | null
          from_member_balance_after: number | null
          from_member_balance_before: number | null
          from_member_id: string | null
          from_member_name: string | null
          id: string
          initiated_by_member_id: string | null
          initiated_by_member_name: string | null
          note: string | null
          to_bucket_balance_after: number | null
          to_bucket_balance_before: number | null
          to_bucket_id: string | null
          to_bucket_name: string | null
          to_member_balance_after: number | null
          to_member_balance_before: number | null
          to_member_id: string | null
          to_member_name: string | null
          type: string
        }
        Insert: {
          amount: number
          auto_organize_run_id?: string | null
          created_at?: string
          family_id: string
          float_balance_after?: number | null
          float_balance_before?: number | null
          from_bucket_balance_after?: number | null
          from_bucket_balance_before?: number | null
          from_bucket_id?: string | null
          from_bucket_name?: string | null
          from_member_balance_after?: number | null
          from_member_balance_before?: number | null
          from_member_id?: string | null
          from_member_name?: string | null
          id?: string
          initiated_by_member_id?: string | null
          initiated_by_member_name?: string | null
          note?: string | null
          to_bucket_balance_after?: number | null
          to_bucket_balance_before?: number | null
          to_bucket_id?: string | null
          to_bucket_name?: string | null
          to_member_balance_after?: number | null
          to_member_balance_before?: number | null
          to_member_id?: string | null
          to_member_name?: string | null
          type: string
        }
        Update: {
          amount?: number
          auto_organize_run_id?: string | null
          created_at?: string
          family_id?: string
          float_balance_after?: number | null
          float_balance_before?: number | null
          from_bucket_balance_after?: number | null
          from_bucket_balance_before?: number | null
          from_bucket_id?: string | null
          from_bucket_name?: string | null
          from_member_balance_after?: number | null
          from_member_balance_before?: number | null
          from_member_id?: string | null
          from_member_name?: string | null
          id?: string
          initiated_by_member_id?: string | null
          initiated_by_member_name?: string | null
          note?: string | null
          to_bucket_balance_after?: number | null
          to_bucket_balance_before?: number | null
          to_bucket_id?: string | null
          to_bucket_name?: string | null
          to_member_balance_after?: number | null
          to_member_balance_before?: number | null
          to_member_id?: string | null
          to_member_name?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_auto_organize_run_id_fkey"
            columns: ["auto_organize_run_id"]
            isOneToOne: false
            referencedRelation: "auto_organize_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_from_bucket_id_fkey"
            columns: ["from_bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_from_member_id_fkey"
            columns: ["from_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_initiated_by_member_id_fkey"
            columns: ["initiated_by_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_to_bucket_id_fkey"
            columns: ["to_bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_to_member_id_fkey"
            columns: ["to_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
      webauthn_challenges: {
        Row: {
          challenge: string
          created_at: string
          expires_at: string
          family_id: string | null
          id: string
          kind: string
          member_id: string | null
        }
        Insert: {
          challenge: string
          created_at?: string
          expires_at: string
          family_id?: string | null
          id?: string
          kind: string
          member_id?: string | null
        }
        Update: {
          challenge?: string
          created_at?: string
          expires_at?: string
          family_id?: string | null
          id?: string
          kind?: string
          member_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webauthn_challenges_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      transactions_client: {
        Row: {
          amount: number | null
          auto_organize_kind: string | null
          auto_organize_run_id: string | null
          auto_organize_run_trigger: string | null
          created_at: string | null
          family_id: string | null
          float_balance_after: number | null
          float_balance_before: number | null
          from_bucket_balance_after: number | null
          from_bucket_balance_before: number | null
          from_bucket_id: string | null
          from_bucket_name: string | null
          from_member_balance_after: number | null
          from_member_balance_before: number | null
          from_member_id: string | null
          from_member_name: string | null
          id: string | null
          initiated_by_member_id: string | null
          initiated_by_member_name: string | null
          note: string | null
          to_bucket_balance_after: number | null
          to_bucket_balance_before: number | null
          to_bucket_id: string | null
          to_bucket_name: string | null
          to_member_balance_after: number | null
          to_member_balance_before: number | null
          to_member_id: string | null
          to_member_name: string | null
          type: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_auto_organize_run_id_fkey"
            columns: ["auto_organize_run_id"]
            isOneToOne: false
            referencedRelation: "auto_organize_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_from_bucket_id_fkey"
            columns: ["from_bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_from_member_id_fkey"
            columns: ["from_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_initiated_by_member_id_fkey"
            columns: ["initiated_by_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_to_bucket_id_fkey"
            columns: ["to_bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_to_member_id_fkey"
            columns: ["to_member_id"]
            isOneToOne: false
            referencedRelation: "family_members"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _auto_organize_apply_line: {
        Args: {
          p_amount: number
          p_auto_organize_run_id: string
          p_family_id: string
          p_float_member_id: string
          p_from_member_id: string
          p_note: string
          p_owner_member_id: string
          p_to_bucket_id: string
        }
        Returns: string
      }
      _auto_organize_sweep_line: {
        Args: {
          p_amount: number
          p_auto_organize_run_id: string
          p_family_id: string
          p_float_member_id: string
          p_from_bucket_id: string
          p_from_member_id: string
          p_note: string
          p_owner_member_id: string
          p_to_bucket_id: string
        }
        Returns: string
      }
      add_manual_account: {
        Args: { p_amount: number; p_kind?: string; p_label: string }
        Returns: string
      }
      anon_exposed_surface: { Args: never; Returns: Json }
      auth_family_id: { Args: never; Returns: string }
      auth_member_id: { Args: never; Returns: string }
      auth_role: { Args: never; Returns: string }
      apply_plan_draft: { Args: { p_changes: Json }; Returns: undefined }
      add_plan_line: {
        Args: {
          p_amount_cents?: number
          p_bucket_id?: string
          p_name?: string
          p_notes?: string
          p_paid_by?: string
          p_percent_bp?: number
          p_section: string
          p_unit: string
        }
        Returns: string
      }
      auto_organize_cadence_summary: {
        Args: {
          p_auto_organize_type: string
          p_days_of_month: number[]
          p_interval_count: number
          p_interval_unit: string
          p_start_date: string
        }
        Returns: string
      }
      auto_organize_days_key: { Args: { p_days: number[] }; Returns: string }
      auto_organize_display_name: {
        Args: {
          p_auto_organize_type: string
          p_days_of_month: number[]
          p_interval_count: number
          p_interval_unit: string
          p_name: string
          p_start_date: string
        }
        Returns: string
      }
      auto_organize_history_note: {
        Args: {
          p_auto_organize_type: string
          p_days_of_month: number[]
          p_interval_count: number
          p_interval_unit: string
          p_kind: string
          p_name: string
          p_start_date: string
        }
        Returns: string
      }
      auto_organize_is_due_on: {
        Args: {
          p_auto_organize_type: string
          p_days_of_month: number[]
          p_interval_count: number
          p_interval_unit: string
          p_local_date: string
          p_start_date: string
        }
        Returns: boolean
      }
      bucket_move_is_child_internal: {
        Args: {
          p_from_bucket_id: string
          p_from_member_id: string
          p_to_bucket_id: string
        }
        Returns: boolean
      }
      bucket_visible_to_adults: {
        Args: { p_bucket_id: string }
        Returns: boolean
      }
      caller_visible_transaction_ids: { Args: never; Returns: string[] }
      card_effective_debt: {
        Args: { p_balance: number; p_pending: number }
        Returns: number
      }
      check_pre_auth_rate_limit: {
        Args: { p_endpoint: string; p_ip: string }
        Returns: boolean
      }
      check_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      claim_stale_enrollments: {
        Args: { p_claim_ttl: string; p_limit: number; p_stale_before: string }
        Returns: {
          access_token: string
          id: string
        }[]
      }
      claim_stale_plaid_items: {
        Args: { p_claim_ttl: string; p_limit: number; p_stale_before: string }
        Returns: {
          access_token: string
          family_id: string
          id: string
        }[]
      }
      claim_stale_simplefin_connections: {
        Args: { p_claim_ttl: string; p_limit: number; p_stale_before: string }
        Returns: {
          access_url: string
          family_id: string
          id: string
        }[]
      }
      cleanup_demo_households: { Args: never; Returns: undefined }
      cleanup_rate_limit_hits: { Args: never; Returns: number }
      client_extra_privileges: { Args: never; Returns: Json }
      client_float_balance_after: {
        Args: { p_transaction_id: string }
        Returns: number
      }
      client_float_balance_before: {
        Args: { p_transaction_id: string }
        Returns: number
      }
      create_bucket_group: { Args: { p_name: string }; Returns: string }
      delete_bucket: { Args: { p_bucket_id: string }; Returns: undefined }
      discard_plan_draft: { Args: never; Returns: undefined }
      delete_bucket_group: { Args: { p_group_id: string }; Returns: undefined }
      delete_household: { Args: never; Returns: undefined }
      delete_manual_account: {
        Args: { p_account_id: string }
        Returns: undefined
      }
      delete_plan_line: { Args: { p_line_id: string }; Returns: undefined }
      end_demo: { Args: never; Returns: undefined }
      ensure_member_bucket_orders: { Args: never; Returns: undefined }
      export_household_data: { Args: never; Returns: Json }
      family_linked_child_member_ids: { Args: never; Returns: string[] }
      format_auto_organize_day_of_month: {
        Args: { p_day: number }
        Returns: string
      }
      generate_join_code: { Args: never; Returns: string }
      get_float_balance: { Args: never; Returns: number }
      get_home_balance_breakdown: { Args: never; Returns: Json }
      get_home_page_data: { Args: never; Returns: Json }
      give_money: {
        Args: { p_amount: number; p_note?: string; p_to_member_id: string }
        Returns: string
      }
      is_cash_account_type: { Args: { p_type: string }; Returns: boolean }
      is_credit_card_account_type: {
        Args: { p_type: string }
        Returns: boolean
      }
      leave_household: { Args: never; Returns: undefined }
      login_roster: { Args: { p_code: string }; Returns: Json }
      login_webauthn_options: {
        Args: { p_family_id: string; p_member_id: string }
        Returns: Json
      }
      member_child_give_net: {
        Args: { p_child_member_id: string }
        Returns: number
      }
      member_child_virtual_balance: {
        Args: { p_child_member_id: string }
        Returns: number
      }
      bootstrap_oauth_household: { Args: never; Returns: string }
      member_float: { Args: { p_member_id: string }; Returns: number }
      member_has_linked_account: {
        Args: { p_member_id: string }
        Returns: boolean
      }
      member_login_methods: {
        Args: { p_family_id: string; p_member_id: string }
        Returns: Json
      }
      member_session_lookup: {
        Args: { p_family_id: string; p_member_id: string }
        Returns: Json
      }
      move_money: {
        Args: {
          p_amount: number
          p_from_bucket_id: string
          p_note?: string
          p_to_bucket_id: string
        }
        Returns: string
      }
      pre_auth_client_ip: { Args: { p_headers: Json }; Returns: string }
      pre_auth_is_ip: { Args: { p_text: string }; Returns: boolean }
      pre_auth_rate_limit: { Args: { p_endpoint: string }; Returns: undefined }
      record_pin_failure: {
        Args: { p_max_attempts?: number; p_member_id: string }
        Returns: {
          attempts: number
          locked: boolean
        }[]
      }
      rename_bucket_group: {
        Args: { p_group_id: string; p_name: string }
        Returns: undefined
      }
      reorder_bucket: {
        Args: { p_bucket_id: string; p_direction: string }
        Returns: undefined
      }
      reorder_buckets: {
        Args: { p_ordered_bucket_ids: string[] }
        Returns: undefined
      }
      reorder_plan_lines: {
        Args: { p_line_ids: string[]; p_section: string }
        Returns: undefined
      }
      report_client_error: {
        Args: {
          p_app_version?: string
          p_browser?: string
          p_kind: string
          p_message: string
          p_route?: string
          p_stack?: string
        }
        Returns: undefined
      }
      reserve_pin_attempt: {
        Args: { p_max_attempts?: number; p_member_id: string }
        Returns: {
          attempts: number
          locked: boolean
        }[]
      }
      return_from_child: {
        Args: { p_amount: number; p_from_child_id: string; p_note?: string }
        Returns: string
      }
      revoke_member_sessions: {
        Args: { p_family_id: string; p_user_id: string }
        Returns: undefined
      }
      rotate_family_join_code: { Args: never; Returns: string }
      run_auto_organize: {
        Args: {
          p_auto_organize_id: string
          p_run_on?: string
          p_trigger: string
          p_triggered_by_member_id?: string
        }
        Returns: string
      }
      run_due_auto_organizes: { Args: { p_as_of?: string }; Returns: number }
      save_bank_order: { Args: { p_keys: string[] }; Returns: undefined }
      save_bucket_layout: { Args: { p_layout: Json }; Returns: undefined }
      set_plan_draft_amount: {
        Args: {
          p_amount_cents?: number
          p_line_id: string
          p_percent_bp?: number
          p_unit: string
        }
        Returns: undefined
      }
      set_plan_line_amount: {
        Args: {
          p_amount_cents?: number
          p_line_id: string
          p_percent_bp?: number
          p_unit: string
        }
        Returns: undefined
      }
      start_demo: { Args: { p_timezone?: string }; Returns: string }
      start_plan_draft: { Args: never; Returns: undefined }
      transaction_visible_to_caller: {
        Args: { p_transaction_id: string }
        Returns: boolean
      }
      trigger_scheduled_balance_refresh: { Args: never; Returns: undefined }
      update_manual_account: {
        Args: { p_account_id: string; p_amount: number; p_label: string }
        Returns: undefined
      }
      update_plan_line_details: {
        Args: {
          p_line_id: string
          p_name?: string
          p_notes?: string
          p_paid_by?: string
        }
        Returns: undefined
      }
      update_transaction_note: {
        Args: { p_note: string; p_transaction_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

