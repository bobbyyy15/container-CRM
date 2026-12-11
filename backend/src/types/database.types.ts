export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: Json | null
          id: string
          summary: string
          target_id: string | null
          target_type: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          summary: string
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          summary?: string
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          created_at: string
          id: string
          name: string
          state_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          state_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cities_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          account_claimed_at: string | null
          account_owner_pic_id: string | null
          address_city: string | null
          address_country: string | null
          address_postal_code: string | null
          address_state: string | null
          address_street: string | null
          created_at: string
          id: string
          industry: string | null
          name: string
          name_normalized: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_claimed_at?: string | null
          account_owner_pic_id?: string | null
          address_city?: string | null
          address_country?: string | null
          address_postal_code?: string | null
          address_state?: string | null
          address_street?: string | null
          created_at?: string
          id?: string
          industry?: string | null
          name: string
          name_normalized: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_claimed_at?: string | null
          account_owner_pic_id?: string | null
          address_city?: string | null
          address_country?: string | null
          address_postal_code?: string | null
          address_state?: string | null
          address_street?: string | null
          created_at?: string
          id?: string
          industry?: string | null
          name?: string
          name_normalized?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_account_owner_pic_id_fkey"
            columns: ["account_owner_pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
        ]
      }
      company_contacts: {
        Row: {
          company_id: string
          contact_id: string
          is_primary: boolean
          role_title: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id: string
          is_primary?: boolean
          role_title?: string | null
        }
        Update: {
          company_id?: string
          contact_id?: string
          is_primary?: boolean
          role_title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          created_at: string
          email_2: string | null
          email_2_normalized: string | null
          email_active: string | null
          email_active_normalized: string | null
          first_name: string
          id: string
          last_name: string | null
          name: string | null
          phone_2: string | null
          phone_2_normalized: string | null
          phone_direct: string | null
          phone_direct_normalized: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_2?: string | null
          email_2_normalized?: string | null
          email_active?: string | null
          email_active_normalized?: string | null
          first_name: string
          id?: string
          last_name?: string | null
          name?: never
          phone_2?: string | null
          phone_2_normalized?: string | null
          phone_direct?: string | null
          phone_direct_normalized?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email_2?: string | null
          email_2_normalized?: string | null
          email_active?: string | null
          email_active_normalized?: string | null
          first_name?: string
          id?: string
          last_name?: string | null
          name?: never
          phone_2?: string | null
          phone_2_normalized?: string | null
          phone_direct?: string | null
          phone_direct_normalized?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      container_categories: {
        Row: {
          code: string | null
          created_at: string
          description: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      container_conditions: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      container_sizes: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      contract_inventory_allocations: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          fulfilled_at: string | null
          id: string
          inventory_id: string
          quantity: number
          released_at: string | null
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          fulfilled_at?: string | null
          id?: string
          inventory_id: string
          quantity: number
          released_at?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          fulfilled_at?: string | null
          id?: string
          inventory_id?: string
          quantity?: number
          released_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_inventory_allocations_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_inventory_allocations_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_inventory_allocations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_inventory_allocations_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          company_id: string
          contract_number: string
          created_at: string
          delivery_date: string | null
          id: string
          pickup_date: string | null
          pickup_status: string
          sale_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contract_number: string
          created_at?: string
          delivery_date?: string | null
          id?: string
          pickup_date?: string | null
          pickup_status?: string
          sale_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          contract_number?: string
          created_at?: string
          delivery_date?: string | null
          id?: string
          pickup_date?: string | null
          pickup_status?: string
          sale_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contracts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "contracts_view"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "contracts_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      countries: {
        Row: {
          code: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      customer_accounts: {
        Row: {
          client_code: string
          company_id: string
          contact_id: string | null
          created_at: string
          first_transaction_date: string
          id: string
          owner_pic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_code: string
          company_id: string
          contact_id?: string | null
          created_at?: string
          first_transaction_date: string
          id?: string
          owner_pic_id?: string | null
          updated_at?: string
        }
        Update: {
          client_code?: string
          company_id?: string
          contact_id?: string | null
          created_at?: string
          first_transaction_date?: string
          id?: string
          owner_pic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_accounts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_accounts_owner_pic_id_fkey"
            columns: ["owner_pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_activity: {
        Row: {
          calls_answered: number
          calls_completed: number
          calls_unanswered: number
          created_at: string
          created_by: string | null
          email_replies: number
          emails_auto: number
          emails_bounced: number
          emails_completed: number | null
          emails_manual: number
          entry_date: string
          id: string
          notes: string | null
          pic_id: string
          text_replies: number
          texts_completed: number
          texts_opted_out: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calls_answered?: number
          calls_completed?: number
          calls_unanswered?: number
          created_at?: string
          created_by?: string | null
          email_replies?: number
          emails_auto?: number
          emails_bounced?: number
          emails_completed?: never
          emails_manual?: number
          entry_date?: string
          id?: string
          notes?: string | null
          pic_id: string
          text_replies?: number
          texts_completed?: number
          texts_opted_out?: number
          updated_at?: string
        }
        Update: {
          calls_answered?: number
          calls_completed?: number
          calls_unanswered?: number
          created_at?: string
          created_by?: string | null
          email_replies?: number
          emails_auto?: number
          emails_bounced?: number
          emails_completed?: never
          emails_manual?: number
          entry_date?: string
          id?: string
          notes?: string | null
          pic_id?: string
          text_replies?: number
          texts_completed?: number
          texts_opted_out?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_activity_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_activity_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_targets: {
        Row: {
          daily_call_target_min: number
          daily_call_target_preferred: number
          daily_email_target: number
          daily_text_target: number
          id: boolean
          monthly_gross_profit_target: number
          updated_at: string
          updated_by: string | null
          working_days_per_month: number
        }
        ComputedFields: never
        Insert: {
          daily_call_target_min?: number
          daily_call_target_preferred?: number
          daily_email_target?: number
          daily_text_target?: number
          id?: boolean
          monthly_gross_profit_target?: number
          updated_at?: string
          updated_by?: string | null
          working_days_per_month?: number
        }
        Update: {
          daily_call_target_min?: number
          daily_call_target_preferred?: number
          daily_email_target?: number
          daily_text_target?: number
          id?: boolean
          monthly_gross_profit_target?: number
          updated_at?: string
          updated_by?: string | null
          working_days_per_month?: number
        }
        Relationships: [
          {
            foreignKeyName: "daily_targets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      document_counters: {
        Row: {
          last_value: number
          prefix: string
          year: number
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          prefix: string
          year: number
        }
        Update: {
          last_value?: number
          prefix?: string
          year?: number
        }
        Relationships: []
      }
      domain_events: {
        Row: {
          actor_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          event_type: string
          id: string
          payload: Json | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          event_type: string
          id?: string
          payload?: Json | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          event_type?: string
          id?: string
          payload?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "domain_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      google_oauth_credentials: {
        Row: {
          created_at: string
          google_email: string
          refresh_token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          google_email: string
          refresh_token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          google_email?: string
          refresh_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_oauth_credentials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      google_oauth_states: {
        Row: {
          consumed_at: string | null
          created_at: string
          expires_at: string
          state_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          state_hash: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          state_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_oauth_states_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      google_sheet_links: {
        Row: {
          created_at: string
          last_synced_at: string | null
          pic_id: string
          profile_id: string
          snapshot: NonNullable<Json>
          spreadsheet_id: string
          spreadsheet_url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_synced_at?: string | null
          pic_id: string
          profile_id: string
          snapshot?: NonNullable<Json>
          spreadsheet_id: string
          spreadsheet_url: string
        }
        Update: {
          created_at?: string
          last_synced_at?: string | null
          pic_id?: string
          profile_id?: string
          snapshot?: NonNullable<Json>
          spreadsheet_id?: string
          spreadsheet_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_sheet_links_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_sheet_links_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      import_batches: {
        Row: {
          completed_at: string | null
          conflict_rows: number
          created_at: string
          created_by: string
          duplicate_rows: number
          error_rows: number
          filename: string | null
          id: string
          imported_rows: number
          mode: string
          removed_rows: number
          skipped_rows: number
          status: string
          total_rows: number
          unchanged_rows: number
          unmatched_rows: number
          updated_rows: number
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          conflict_rows?: number
          created_at?: string
          created_by: string
          duplicate_rows?: number
          error_rows?: number
          filename?: string | null
          id?: string
          imported_rows?: number
          mode?: string
          removed_rows?: number
          skipped_rows?: number
          status?: string
          total_rows?: number
          unchanged_rows?: number
          unmatched_rows?: number
          updated_rows?: number
        }
        Update: {
          completed_at?: string | null
          conflict_rows?: number
          created_at?: string
          created_by?: string
          duplicate_rows?: number
          error_rows?: number
          filename?: string | null
          id?: string
          imported_rows?: number
          mode?: string
          removed_rows?: number
          skipped_rows?: number
          status?: string
          total_rows?: number
          unchanged_rows?: number
          unmatched_rows?: number
          updated_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "import_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      import_rows: {
        Row: {
          batch_id: string
          company_id: string | null
          contact_id: string | null
          created_at: string
          id: string
          prospect_id: string | null
          raw_data: NonNullable<Json>
          reason: string | null
          row_number: number
          status: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          prospect_id?: string | null
          raw_data: NonNullable<Json>
          reason?: string | null
          row_number: number
          status: string
        }
        Update: {
          batch_id?: string
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          prospect_id?: string | null
          raw_data?: NonNullable<Json>
          reason?: string | null
          row_number?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_rows_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_rows_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_rows_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "prospect_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      import_staging_conflicts: {
        Row: {
          batch_id: string
          candidate_matches: Json | null
          conflict_reason: string
          created_at: string
          id: string
          raw_data: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          candidate_matches?: Json | null
          conflict_reason: string
          created_at?: string
          id?: string
          raw_data: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          candidate_matches?: Json | null
          conflict_reason?: string
          created_at?: string
          id?: string
          raw_data?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      inquiries: {
        Row: {
          alt_asking_price: number | null
          alt_container_condition_id: string | null
          alt_container_size_id: string | null
          alt_notes: string | null
          alt_quantity: number | null
          alternative_offer: string | null
          asking_price: number | null
          company_id: string
          contact_id: string
          container_condition_id: string | null
          container_size_id: string | null
          country: string | null
          created_at: string
          customer_account_id: string | null
          entry_origin: string | null
          follow_up_date: string | null
          id: string
          needed_by_date: string | null
          pic_id: string | null
          quantity: number | null
          rejection_reason: string | null
          remarks: string | null
          requirements: string | null
          source_warm_lead_id: string | null
          special_requirements: string | null
          state_province: string | null
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
          notify_procurement_of_new_ticket: undefined | null
        }
        ComputedFields: "notify_procurement_of_new_ticket"
        Insert: {
          alt_asking_price?: number | null
          alt_container_condition_id?: string | null
          alt_container_size_id?: string | null
          alt_notes?: string | null
          alt_quantity?: number | null
          alternative_offer?: string | null
          asking_price?: number | null
          company_id: string
          contact_id: string
          container_condition_id?: string | null
          container_size_id?: string | null
          country?: string | null
          created_at?: string
          customer_account_id?: string | null
          entry_origin?: never
          follow_up_date?: string | null
          id?: string
          needed_by_date?: string | null
          pic_id?: string | null
          quantity?: number | null
          rejection_reason?: string | null
          remarks?: string | null
          requirements?: string | null
          source_warm_lead_id?: string | null
          special_requirements?: string | null
          state_province?: string | null
          status?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          alt_asking_price?: number | null
          alt_container_condition_id?: string | null
          alt_container_size_id?: string | null
          alt_notes?: string | null
          alt_quantity?: number | null
          alternative_offer?: string | null
          asking_price?: number | null
          company_id?: string
          contact_id?: string
          container_condition_id?: string | null
          container_size_id?: string | null
          country?: string | null
          created_at?: string
          customer_account_id?: string | null
          entry_origin?: never
          follow_up_date?: string | null
          id?: string
          needed_by_date?: string | null
          pic_id?: string | null
          quantity?: number | null
          rejection_reason?: string | null
          remarks?: string | null
          requirements?: string | null
          source_warm_lead_id?: string | null
          special_requirements?: string | null
          state_province?: string | null
          status?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inquiries_alt_container_condition_id_fkey"
            columns: ["alt_container_condition_id"]
            isOneToOne: false
            referencedRelation: "container_conditions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_alt_container_size_id_fkey"
            columns: ["alt_container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_container_condition_id_fkey"
            columns: ["container_condition_id"]
            isOneToOne: false
            referencedRelation: "container_conditions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "customer_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "customer_accounts_view"
            referencedColumns: ["customer_account_id"]
          },
          {
            foreignKeyName: "inquiries_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_source_warm_lead_id_fkey"
            columns: ["source_warm_lead_id"]
            isOneToOne: false
            referencedRelation: "warm_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_validated_by_fkey"
            columns: ["validated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory: {
        Row: {
          city: string | null
          container_category: string
          container_condition: string
          container_size: string
          country: string
          created_at: string
          created_by: string | null
          depot_name: string
          id: string
          notes: string | null
          quantity_available: number
          quantity_reserved: number
          state_province: string | null
          status: string
          target_sell_price: number | null
          unit_cost: number
          unit_serial_numbers: string[] | null
          updated_at: string
          updated_by: string | null
          vendor_supplier: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          container_category?: string
          container_condition: string
          container_size: string
          country?: string
          created_at?: string
          created_by?: string | null
          depot_name: string
          id?: string
          notes?: string | null
          quantity_available?: number
          quantity_reserved?: number
          state_province?: string | null
          status?: string
          target_sell_price?: number | null
          unit_cost?: number
          unit_serial_numbers?: string[] | null
          updated_at?: string
          updated_by?: string | null
          vendor_supplier?: string | null
        }
        Update: {
          city?: string | null
          container_category?: string
          container_condition?: string
          container_size?: string
          country?: string
          created_at?: string
          created_by?: string | null
          depot_name?: string
          id?: string
          notes?: string | null
          quantity_available?: number
          quantity_reserved?: number
          state_province?: string | null
          status?: string
          target_sell_price?: number | null
          unit_cost?: number
          unit_serial_numbers?: string[] | null
          updated_at?: string
          updated_by?: string | null
          vendor_supplier?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      masterpay_records: {
        Row: {
          additional_markup: number
          created_at: string
          created_by: string | null
          credit: number
          id: string
          payment_amount: number | null
          payment_date: string | null
          payment_status: string
          release_date: string | null
          remarks: string | null
          sale_id: string
          unit_location: string | null
          updated_at: string
          updated_by: string | null
          vendor_invoice_reference: string | null
        }
        ComputedFields: never
        Insert: {
          additional_markup?: number
          created_at?: string
          created_by?: string | null
          credit?: number
          id?: string
          payment_amount?: number | null
          payment_date?: string | null
          payment_status?: string
          release_date?: string | null
          remarks?: string | null
          sale_id: string
          unit_location?: string | null
          updated_at?: string
          updated_by?: string | null
          vendor_invoice_reference?: string | null
        }
        Update: {
          additional_markup?: number
          created_at?: string
          created_by?: string | null
          credit?: number
          id?: string
          payment_amount?: number | null
          payment_date?: string | null
          payment_status?: string
          release_date?: string | null
          remarks?: string | null
          sale_id?: string
          unit_location?: string | null
          updated_at?: string
          updated_by?: string | null
          vendor_invoice_reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "masterpay_records_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "masterpay_records_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "contracts_view"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "masterpay_records_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "masterpay_records_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          message: string | null
          profile_id: string
          read: boolean
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          message?: string | null
          profile_id: string
          read?: boolean
          title: string
          type: string
        }
        Update: {
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          message?: string | null
          profile_id?: string
          read?: boolean
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pic_access_grants: {
        Row: {
          can_edit: boolean
          created_at: string
          expires_at: string | null
          granted_by: string | null
          grantee_profile_id: string
          id: string
          pic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          grantee_profile_id: string
          id?: string
          pic_id: string
          updated_at?: string
        }
        Update: {
          can_edit?: boolean
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          grantee_profile_id?: string
          id?: string
          pic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pic_access_grants_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pic_access_grants_grantee_profile_id_fkey"
            columns: ["grantee_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pic_access_grants_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
        ]
      }
      pics: {
        Row: {
          created_at: string
          id: string
          name: string
          profile_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          profile_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          profile_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pics_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          phone: string | null
          role: string
          status: string
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          phone?: string | null
          role?: string
          status?: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          phone?: string | null
          role?: string
          status?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      prospect_clients: {
        Row: {
          category: string
          company_id: string | null
          contact_id: string | null
          conversion_channel: string | null
          conversion_reason: string | null
          converted_at: string | null
          created_at: string
          id: string
          lifecycle_status: string
          pic_id: string | null
          removed_at: string | null
          source_data: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          company_id?: string | null
          contact_id?: string | null
          conversion_channel?: string | null
          conversion_reason?: string | null
          converted_at?: string | null
          created_at?: string
          id?: string
          lifecycle_status?: string
          pic_id?: string | null
          removed_at?: string | null
          source_data?: Json | null
          updated_at?: string
        }
        Update: {
          category?: string
          company_id?: string | null
          contact_id?: string | null
          conversion_channel?: string | null
          conversion_reason?: string | null
          converted_at?: string | null
          created_at?: string
          id?: string
          lifecycle_status?: string
          pic_id?: string | null
          removed_at?: string | null
          source_data?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospect_clients_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospect_clients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospect_clients_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
        ]
      }
      quotation_items: {
        Row: {
          created_at: string
          description: string
          id: string
          quantity: number
          quotation_id: string
          total_price: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          quantity?: number
          quotation_id: string
          total_price: number
          unit_price: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          quantity?: number
          quotation_id?: string
          total_price?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          company_id: string
          contact_id: string
          created_at: string
          id: string
          inquiry_id: string | null
          notes: string | null
          pic_id: string | null
          status: string
          total_amount: number
          updated_at: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id: string
          created_at?: string
          id?: string
          inquiry_id?: string | null
          notes?: string | null
          pic_id?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          company_id?: string
          contact_id?: string
          created_at?: string
          id?: string
          inquiry_id?: string | null
          notes?: string | null
          pic_id?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
        ]
      }
      removed_entries: {
        Row: {
          company_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          id: string
          identity_type: string
          normalized_value: string | null
          reason: string
          source: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          identity_type: string
          normalized_value?: string | null
          reason: string
          source?: string
        }
        Update: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          identity_type?: string
          normalized_value?: string | null
          reason?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "removed_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "removed_entries_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "removed_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          buying_cost: number
          company_id: string
          container_category_id: string | null
          container_condition_id: string | null
          container_size_id: string | null
          created_at: string
          customer_account_id: string
          gross_profit: number
          id: string
          invoice_number: string | null
          pic_id: string | null
          quotation_id: string | null
          revenue: number
          sale_date: string | null
          sale_number: string | null
          status: string
          total_units: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buying_cost?: number
          company_id: string
          container_category_id?: string | null
          container_condition_id?: string | null
          container_size_id?: string | null
          created_at?: string
          customer_account_id: string
          gross_profit?: number
          id?: string
          invoice_number?: string | null
          pic_id?: string | null
          quotation_id?: string | null
          revenue?: number
          sale_date?: string | null
          sale_number?: string | null
          status?: string
          total_units?: number
          updated_at?: string
        }
        Update: {
          buying_cost?: number
          company_id?: string
          container_category_id?: string | null
          container_condition_id?: string | null
          container_size_id?: string | null
          created_at?: string
          customer_account_id?: string
          gross_profit?: number
          id?: string
          invoice_number?: string | null
          pic_id?: string | null
          quotation_id?: string | null
          revenue?: number
          sale_date?: string | null
          sale_number?: string | null
          status?: string
          total_units?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_container_category_id_fkey"
            columns: ["container_category_id"]
            isOneToOne: false
            referencedRelation: "container_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_container_condition_id_fkey"
            columns: ["container_condition_id"]
            isOneToOne: false
            referencedRelation: "container_conditions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "customer_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "customer_accounts_view"
            referencedColumns: ["customer_account_id"]
          },
          {
            foreignKeyName: "sales_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      service_territories: {
        Row: {
          created_at: string
          description: string | null
          enabled: boolean
          id: string
          name: string
          region: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          name: string
          region?: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          name?: string
          region?: string
          sort_order?: number
        }
        Relationships: []
      }
      states: {
        Row: {
          code: string
          country_id: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          country_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          code?: string
          country_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "states_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
        ]
      }
      warm_leads: {
        Row: {
          company_id: string
          contact_id: string
          converted_at: string | null
          country: string | null
          created_at: string
          entry_origin: string | null
          follow_up_date: string | null
          follow_up_notes: string | null
          id: string
          notes: string | null
          pic_id: string | null
          previous_inquiry_indicator: boolean
          removed_at: string | null
          source: string | null
          source_inquiry_id: string | null
          source_prospect_id: string | null
          state_province: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id: string
          converted_at?: string | null
          country?: string | null
          created_at?: string
          entry_origin?: never
          follow_up_date?: string | null
          follow_up_notes?: string | null
          id?: string
          notes?: string | null
          pic_id?: string | null
          previous_inquiry_indicator?: boolean
          removed_at?: string | null
          source?: string | null
          source_inquiry_id?: string | null
          source_prospect_id?: string | null
          state_province?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          contact_id?: string
          converted_at?: string | null
          country?: string | null
          created_at?: string
          entry_origin?: never
          follow_up_date?: string | null
          follow_up_notes?: string | null
          id?: string
          notes?: string | null
          pic_id?: string | null
          previous_inquiry_indicator?: boolean
          removed_at?: string | null
          source?: string | null
          source_inquiry_id?: string | null
          source_prospect_id?: string | null
          state_province?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warm_leads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warm_leads_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warm_leads_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warm_leads_source_inquiry_id_fkey"
            columns: ["source_inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warm_leads_source_prospect_id_fkey"
            columns: ["source_prospect_id"]
            isOneToOne: false
            referencedRelation: "prospect_clients"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      contracts_view: {
        Row: {
          allocated_quantity: number | null
          company_name: string | null
          contract_number: string | null
          contract_status: string | null
          created_at: string | null
          id: string | null
          inventory_id: string | null
          inventory_label: string | null
          items: Json | null
          pic_id: string | null
          pic_name: string | null
          pickup_date: string | null
          pickup_status: string | null
          primary_contact: Json | null
          revenue: number | null
          sale_id: string | null
          sale_number: string | null
          stored_pickup_status: string | null
          total_units: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "contract_inventory_allocations_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_pic_id_fkey"
            columns: ["pic_id"]
            isOneToOne: false
            referencedRelation: "pics"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_accounts_view: {
        Row: {
          client_code: string | null
          company_id: string | null
          company_name: string | null
          country: string | null
          customer_account_id: string | null
          first_transaction_date: string | null
          last_purchase_date: string | null
          pic_id: string | null
          pic_name: string | null
          primary_contact: Json | null
          sales_count: number | null
          state: string | null
          status: string | null
          total_gross_profit: number | null
          total_revenue: number | null
          total_units: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "customer_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_summary: {
        Row: {
          active_depots: number | null
          active_vendors: number | null
          low_stock_count: number | null
          out_of_stock_count: number | null
          total_available: number | null
          total_records: number | null
          total_reserved: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      app_setting: { Args: { p_key: string | null }; Returns: Json }
      apply_inquiry_alternative: {
        Args: { p_actor_id: string | null; p_inquiry_id: string | null }
        Returns: {
          alt_asking_price: number | null
          alt_container_condition_id: string | null
          alt_container_size_id: string | null
          alt_notes: string | null
          alt_quantity: number | null
          alternative_offer: string | null
          asking_price: number | null
          company_id: string
          contact_id: string
          container_condition_id: string | null
          container_size_id: string | null
          country: string | null
          created_at: string
          customer_account_id: string | null
          entry_origin: string | null
          follow_up_date: string | null
          id: string
          needed_by_date: string | null
          pic_id: string | null
          quantity: number | null
          rejection_reason: string | null
          remarks: string | null
          requirements: string | null
          source_warm_lead_id: string | null
          special_requirements: string | null
          state_province: string | null
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inquiries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      bulk_add_removed_entries: {
        Args: {
          p_actor_id: string | null
          p_block_company?: boolean | null
          p_identifiers: string[] | null
          p_reason: string | null
        }
        Returns: {
          company_name: string
          contact_name: string
          identity_type: string
          normalized_value: string
          raw_value: string
          was_new: boolean
        }[]
      }
      bulk_insert_inventory: {
        Args: { p_actor_id: string | null; p_rows: Json | null }
        Returns: Json
      }
      company_ids_for_pic: {
        Args: { p_pic_id: string | null }
        Returns: {
          company_id: string
        }[]
      }
      convert_prospect_to_warm_lead: {
        Args: {
          p_actor_id: string | null
          p_channel?: string | null
          p_prospect_id: string | null
          p_reason?: string | null
        }
        Returns: {
          company_id: string
          contact_id: string
          converted_at: string | null
          country: string | null
          created_at: string
          entry_origin: string | null
          follow_up_date: string | null
          follow_up_notes: string | null
          id: string
          notes: string | null
          pic_id: string | null
          previous_inquiry_indicator: boolean
          removed_at: string | null
          source: string | null
          source_inquiry_id: string | null
          source_prospect_id: string | null
          state_province: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "warm_leads"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      convert_quotation_to_sale: {
        Args: {
          p_actor_id: string | null
          p_buying_cost: number | null
          p_client_code?: string | null
          p_customer_account_id?: string | null
          p_first_transaction?: boolean | null
          p_quotation_id: string | null
          p_revenue: number | null
          p_sale_date?: string | null
          p_total_units: number | null
        }
        Returns: {
          buying_cost: number
          company_id: string
          container_category_id: string | null
          container_condition_id: string | null
          container_size_id: string | null
          created_at: string
          customer_account_id: string
          gross_profit: number
          id: string
          invoice_number: string | null
          pic_id: string | null
          quotation_id: string | null
          revenue: number
          sale_date: string | null
          sale_number: string | null
          status: string
          total_units: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_contract_with_inventory: {
        Args: {
          p_actor_id: string | null
          p_inventory_id: string | null
          p_pickup_date: string | null
          p_quantity: number | null
          p_sale_id: string | null
        }
        Returns: {
          company_id: string
          contract_number: string
          created_at: string
          delivery_date: string | null
          id: string
          pickup_date: string | null
          pickup_status: string
          sale_id: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "contracts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_inquiry_from_warm_lead: {
        Args: {
          p_actor_id: string | null
          p_asking_price?: number | null
          p_container_condition_id: string | null
          p_container_size_id: string | null
          p_country?: string | null
          p_follow_up_date?: string | null
          p_needed_by_date?: string | null
          p_quantity: number | null
          p_remarks?: string | null
          p_requirements?: string | null
          p_special_requirements?: string | null
          p_state_province?: string | null
          p_warm_lead_id: string | null
        }
        Returns: {
          alt_asking_price: number | null
          alt_container_condition_id: string | null
          alt_container_size_id: string | null
          alt_notes: string | null
          alt_quantity: number | null
          alternative_offer: string | null
          asking_price: number | null
          company_id: string
          contact_id: string
          container_condition_id: string | null
          container_size_id: string | null
          country: string | null
          created_at: string
          customer_account_id: string | null
          entry_origin: string | null
          follow_up_date: string | null
          id: string
          needed_by_date: string | null
          pic_id: string | null
          quantity: number | null
          rejection_reason: string | null
          remarks: string | null
          requirements: string | null
          source_warm_lead_id: string | null
          special_requirements: string | null
          state_province: string | null
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inquiries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_manual_inquiry: {
        Args: {
          p_actor_id: string | null
          p_asking_price?: number | null
          p_city?: string | null
          p_company_name?: string | null
          p_contact_person?: string | null
          p_container_condition_id?: string | null
          p_container_size_id?: string | null
          p_country?: string | null
          p_email?: string | null
          p_follow_up_date?: string | null
          p_needed_by_date?: string | null
          p_new_contact?: boolean | null
          p_phone?: string | null
          p_pic_id?: string | null
          p_quantity?: number | null
          p_remarks?: string | null
          p_requirements?: string | null
          p_special_requirements?: string | null
          p_state_province?: string | null
          p_warm_lead_id?: string | null
        }
        Returns: {
          alt_asking_price: number | null
          alt_container_condition_id: string | null
          alt_container_size_id: string | null
          alt_notes: string | null
          alt_quantity: number | null
          alternative_offer: string | null
          asking_price: number | null
          company_id: string
          contact_id: string
          container_condition_id: string | null
          container_size_id: string | null
          country: string | null
          created_at: string
          customer_account_id: string | null
          entry_origin: string | null
          follow_up_date: string | null
          id: string
          needed_by_date: string | null
          pic_id: string | null
          quantity: number | null
          rejection_reason: string | null
          remarks: string | null
          requirements: string | null
          source_warm_lead_id: string | null
          special_requirements: string | null
          state_province: string | null
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inquiries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_manual_prospect: {
        Args: {
          p_actor_id: string | null
          p_category?: string | null
          p_city?: string | null
          p_company_name: string | null
          p_contact_person?: string | null
          p_country?: string | null
          p_date_added?: string | null
          p_email?: string | null
          p_industry?: string | null
          p_new_contact?: boolean | null
          p_phone?: string | null
          p_pic_id?: string | null
          p_service_location?: string | null
          p_sms_deliverability?: string | null
          p_state_province?: string | null
        }
        Returns: {
          category: string
          company_id: string | null
          contact_id: string | null
          conversion_channel: string | null
          conversion_reason: string | null
          converted_at: string | null
          created_at: string
          id: string
          lifecycle_status: string
          pic_id: string | null
          removed_at: string | null
          source_data: Json | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "prospect_clients"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_manual_sale: {
        Args: {
          p_actor_id: string | null
          p_buying_cost?: number | null
          p_city?: string | null
          p_client_code?: string | null
          p_company_name: string | null
          p_contact_person?: string | null
          p_container_category_id?: string | null
          p_container_condition_id?: string | null
          p_container_size_id?: string | null
          p_country?: string | null
          p_customer_account_id?: string | null
          p_email?: string | null
          p_first_transaction?: boolean | null
          p_invoice_number?: string | null
          p_phone?: string | null
          p_pic_id?: string | null
          p_revenue?: number | null
          p_sale_date?: string | null
          p_sale_number?: string | null
          p_state_province?: string | null
          p_status?: string | null
          p_total_units?: number | null
        }
        Returns: {
          buying_cost: number
          company_id: string
          container_category_id: string | null
          container_condition_id: string | null
          container_size_id: string | null
          created_at: string
          customer_account_id: string
          gross_profit: number
          id: string
          invoice_number: string | null
          pic_id: string | null
          quotation_id: string | null
          revenue: number
          sale_date: string | null
          sale_number: string | null
          status: string
          total_units: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_manual_warm_lead: {
        Args: {
          p_actor_id: string | null
          p_company_name: string | null
          p_contact_person?: string | null
          p_country?: string | null
          p_email?: string | null
          p_follow_up_date?: string | null
          p_follow_up_notes?: string | null
          p_new_contact?: boolean | null
          p_notes?: string | null
          p_phone?: string | null
          p_pic_id?: string | null
          p_previous_inquiry_indicator?: boolean | null
          p_source?: string | null
          p_state_province?: string | null
        }
        Returns: {
          company_id: string
          contact_id: string
          converted_at: string | null
          country: string | null
          created_at: string
          entry_origin: string | null
          follow_up_date: string | null
          follow_up_notes: string | null
          id: string
          notes: string | null
          pic_id: string | null
          previous_inquiry_indicator: boolean
          removed_at: string | null
          source: string | null
          source_inquiry_id: string | null
          source_prospect_id: string | null
          state_province: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "warm_leads"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_quotation_from_inquiry: {
        Args: {
          p_actor_id: string | null
          p_inquiry_id: string | null
          p_items: Json | null
          p_notes?: string | null
          p_valid_until?: string | null
        }
        Returns: {
          company_id: string
          contact_id: string
          created_at: string
          id: string
          inquiry_id: string | null
          notes: string | null
          pic_id: string | null
          status: string
          total_amount: number
          updated_at: string
          valid_until: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "quotations"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_warm_lead_from_inquiry: {
        Args: { p_actor_id: string | null; p_inquiry_id: string | null }
        Returns: {
          company_id: string
          contact_id: string
          converted_at: string | null
          country: string | null
          created_at: string
          entry_origin: string | null
          follow_up_date: string | null
          follow_up_notes: string | null
          id: string
          notes: string | null
          pic_id: string | null
          previous_inquiry_indicator: boolean
          removed_at: string | null
          source: string | null
          source_inquiry_id: string | null
          source_prospect_id: string | null
          state_province: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "warm_leads"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      dedupe_pipeline_by_contact: {
        Args: { p_pic_id?: string | null }
        Returns: {
          deleted: number
          stage: string
        }[]
      }
      dedupe_prospect_clients: { Args: { p_pic_id?: string | null }; Returns: number }
      delete_contract: {
        Args: { p_actor_id: string | null; p_contract_id: string | null }
        Returns: undefined
      }
      delete_pipeline_entries: {
        Args: {
          p_actor_pic_id: string | null
          p_ids: string[] | null
          p_is_admin?: boolean | null
          p_stage: string | null
        }
        Returns: Json
      }
      find_contact_by_identity: {
        Args: { p_email: string | null; p_phone: string | null }
        Returns: Json
      }
      find_customer_account_by_contact: {
        Args: { p_email: string | null; p_phone: string | null }
        Returns: {
          client_code: string
          company_id: string
          contact_id: string | null
          created_at: string
          first_transaction_date: string
          id: string
          owner_pic_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "customer_accounts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      find_or_create_company_contact: {
        Args: {
          p_company_name: string | null
          p_contact_person: string | null
          p_country: string | null
          p_email: string | null
          p_new_contact?: boolean | null
          p_phone: string | null
          p_state_province: string | null
        }
        Returns: Record<string, unknown>
      }
      get_dashboard_charts: { Args: { p_pic_id?: string | null }; Returns: Json }
      get_monthly_report: {
        Args: { p_month_start: string | null; p_pic_id?: string | null }
        Returns: Json
      }
      get_pic_id: { Args: { p_profile_id: string | null }; Returns: string }
      get_stock_for_spec: {
        Args: { p_container_condition: string | null; p_container_size: string | null }
        Returns: Json
      }
      is_pipeline_identity_removed: {
        Args: {
          p_company_id: string | null
          p_contact_id: string | null
          p_email_1?: string | null
          p_email_2?: string | null
          p_phone_1?: string | null
          p_phone_2?: string | null
        }
        Returns: boolean
      }
      list_companies_for_actor: {
        Args: {
          p_is_admin: boolean | null
          p_limit?: number | null
          p_offset?: number | null
          p_pic_id: string | null
          p_search?: string | null
        }
        Returns: Json
      }
      list_contacts_for_actor: {
        Args: {
          p_is_admin: boolean | null
          p_limit?: number | null
          p_offset?: number | null
          p_pic_id: string | null
          p_search?: string | null
        }
        Returns: Json
      }
      log_auto_email: {
        Args: { p_actor_id?: string | null; p_pic_id: string | null }
        Returns: undefined
      }
      lookup_client_by_identity: {
        Args: { p_identity: string | null }
        Returns: {
          company_id: string
          company_name: string
          contact_id: string
          contact_person: string
          country: string
          email: string
          phone: string
          pic_id: string
          pic_name: string
          stage: string
          state_province: string
        }[]
      }
      lookup_customer_accounts: {
        Args: { p_limit?: number | null; p_pic_id?: string | null; p_query: string | null }
        Returns: {
          client_code: string
          company_id: string
          company_name: string
          contact_name: string
          customer_account_id: string
          email: string
          first_transaction_date: string
          last_purchase_date: string
          phone: string
          pic_id: string
          pic_name: string
          sales_count: number
          state: string
          status: string
        }[]
      }
      mark_inquiry_lost: {
        Args: { p_actor_id: string | null; p_inquiry_id: string | null; p_reason: string | null }
        Returns: {
          alt_asking_price: number | null
          alt_container_condition_id: string | null
          alt_container_size_id: string | null
          alt_notes: string | null
          alt_quantity: number | null
          alternative_offer: string | null
          asking_price: number | null
          company_id: string
          contact_id: string
          container_condition_id: string | null
          container_size_id: string | null
          country: string | null
          created_at: string
          customer_account_id: string | null
          entry_origin: string | null
          follow_up_date: string | null
          id: string
          needed_by_date: string | null
          pic_id: string | null
          quantity: number | null
          rejection_reason: string | null
          remarks: string | null
          requirements: string | null
          source_warm_lead_id: string | null
          special_requirements: string | null
          state_province: string | null
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inquiries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      next_client_code: { Args: Record<PropertyKey, never>; Returns: string }
      next_document_number: { Args: { p_prefix: string | null }; Returns: string }
      next_wave_sale_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      normalize_email: { Args: { p_value: string | null }; Returns: string }
      normalize_identity_text: { Args: { p_value: string | null }; Returns: string }
      normalize_phone: { Args: { p_value: string | null }; Returns: string }
      notify_procurement_of_new_ticket: {
        Args: {
          p_inquiry: Omit<
            Database["public"]["Tables"]["inquiries"]["Row"],
            Database["public"]["Tables"]["inquiries"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      pic_transfer_duplicates: {
        Args: { p_source_pic_id: string | null; p_target_profile_id: string | null }
        Returns: Json
      }
      process_prospect_import_batch: {
        Args: {
          p_actor_id: string | null
          p_batch_id?: string | null
          p_filename?: string | null
          p_rows: Json | null
        }
        Returns: Json
      }
      recompute_company_account_owner: {
        Args: { p_company_id: string | null }
        Returns: string
      }
      record_prospect_update_batch: {
        Args: {
          p_actor_id: string | null
          p_batch_id: string | null
          p_counts: Json | null
          p_filename: string | null
          p_mode: string | null
          p_rows: Json | null
        }
        Returns: string
      }
      remove_pipeline_entry: {
        Args: {
          p_actor_id: string | null
          p_block_company?: boolean | null
          p_entity_id: string | null
          p_reason: string | null
          p_stage: string | null
        }
        Returns: {
          company_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          id: string
          identity_type: string
          normalized_value: string | null
          reason: string
          source: string
        }
        SetofOptions: {
          from: "*"
          to: "removed_entries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resolve_sale_customer_account: {
        Args: {
          p_client_code: string | null
          p_company_id: string | null
          p_customer_account_id: string | null
          p_first_transaction: boolean | null
          p_first_transaction_date: string | null
          p_owner_pic_id: string | null
        }
        Returns: {
          client_code: string
          company_id: string
          contact_id: string | null
          created_at: string
          first_transaction_date: string
          id: string
          owner_pic_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_accounts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      restore_removed_entry: {
        Args: { p_actor_id: string | null; p_removed_id: string | null }
        Returns: Json
      }
      transfer_pic: {
        Args: {
          p_actor_id: string | null
          p_keep_duplicates: boolean | null
          p_mode: string | null
          p_source_pic_id: string | null
          p_target_profile_id: string | null
        }
        Returns: Json
      }
      update_contract_lifecycle: {
        Args: {
          p_actor_id: string | null
          p_contract_id: string | null
          p_pickup_date?: string | null
          p_pickup_status?: string | null
          p_set_pickup_date?: boolean | null
          p_status?: string | null
        }
        Returns: {
          company_id: string
          contract_number: string
          created_at: string
          delivery_date: string | null
          id: string
          pickup_date: string | null
          pickup_status: string
          sale_id: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "contracts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      update_quotation_status: {
        Args: { p_actor_id: string | null; p_quotation_id: string | null; p_status: string | null }
        Returns: {
          company_id: string
          contact_id: string
          created_at: string
          id: string
          inquiry_id: string | null
          notes: string | null
          pic_id: string | null
          status: string
          total_amount: number
          updated_at: string
          valid_until: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "quotations"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      upsert_daily_activity: {
        Args: {
          p_actor_id?: string | null
          p_calls_answered?: number | null
          p_calls_completed?: number | null
          p_calls_unanswered?: number | null
          p_email_replies?: number | null
          p_emails_bounced?: number | null
          p_emails_completed?: number | null
          p_entry_date: string | null
          p_notes?: string | null
          p_pic_id: string | null
          p_text_replies?: number | null
          p_texts_completed?: number | null
          p_texts_opted_out?: number | null
        }
        Returns: {
          calls_answered: number
          calls_completed: number
          calls_unanswered: number
          created_at: string
          created_by: string | null
          email_replies: number
          emails_auto: number
          emails_bounced: number
          emails_completed: number | null
          emails_manual: number
          entry_date: string
          id: string
          notes: string | null
          pic_id: string
          text_replies: number
          texts_completed: number
          texts_opted_out: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "daily_activity"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      user_has_pipeline_access: { Args: { p_pic_id: string | null }; Returns: boolean }
      validate_inquiry_ticket: {
        Args: {
          p_actor_id: string | null
          p_alt_asking_price?: number | null
          p_alt_container_condition_id?: string | null
          p_alt_container_size_id?: string | null
          p_alt_notes?: string | null
          p_alt_quantity?: number | null
          p_approved: boolean | null
          p_inquiry_id: string | null
          p_rejection_reason?: string | null
        }
        Returns: {
          alt_asking_price: number | null
          alt_container_condition_id: string | null
          alt_container_size_id: string | null
          alt_notes: string | null
          alt_quantity: number | null
          alternative_offer: string | null
          asking_price: number | null
          company_id: string
          contact_id: string
          container_condition_id: string | null
          container_size_id: string | null
          country: string | null
          created_at: string
          customer_account_id: string | null
          entry_origin: string | null
          follow_up_date: string | null
          id: string
          needed_by_date: string | null
          pic_id: string | null
          quantity: number | null
          rejection_reason: string | null
          remarks: string | null
          requirements: string | null
          source_warm_lead_id: string | null
          special_requirements: string | null
          state_province: string | null
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inquiries"
          isOneToOne: false
          isSetofReturn: true
        }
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
