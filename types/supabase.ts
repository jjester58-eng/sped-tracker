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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      case_managers: {
        Row: {
          created_at: string
          email: string | null
          id: string
          is_active: boolean
          name: string
          school_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          school_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          school_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_managers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      class_periods: {
        Row: {
          created_at: string
          end_time: string | null
          id: string
          is_active: boolean | null
          name: string
          school_id: string
          sort_order: number | null
          start_time: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          school_id: string
          sort_order?: number | null
          start_time?: string | null
        }
        Update: {
          created_at?: string
          end_time?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          school_id?: string
          sort_order?: number | null
          start_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "class_periods_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          class_name: string
          class_period: number | null
          class_period_id: string | null
          created_at: string
          data_entry_person_id: string | null
          id: string
          is_active: boolean
          school_id: string
          school_year: string | null
        }
        ComputedFields: never
        Insert: {
          class_name: string
          class_period?: number | null
          class_period_id?: string | null
          created_at?: string
          data_entry_person_id?: string | null
          id?: string
          is_active?: boolean
          school_id: string
          school_year?: string | null
        }
        Update: {
          class_name?: string
          class_period?: number | null
          class_period_id?: string | null
          created_at?: string
          data_entry_person_id?: string | null
          id?: string
          is_active?: boolean
          school_id?: string
          school_year?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "classes_class_period_id_fkey"
            columns: ["class_period_id"]
            isOneToOne: false
            referencedRelation: "class_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classes_data_entry_person_id_fkey"
            columns: ["data_entry_person_id"]
            isOneToOne: false
            referencedRelation: "data_entry_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      course_offerings: {
        Row: {
          course_code: string | null
          course_name: string
          created_at: string
          credit: number | null
          department: string | null
          grade_levels: string[]
          id: string
          is_active: boolean
          prerequisites: string | null
          school_id: string
          school_year: string
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_code?: string | null
          course_name: string
          created_at?: string
          credit?: number | null
          department?: string | null
          grade_levels?: string[]
          id?: string
          is_active?: boolean
          prerequisites?: string | null
          school_id: string
          school_year: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          course_code?: string | null
          course_name?: string
          created_at?: string
          credit?: number | null
          department?: string | null
          grade_levels?: string[]
          id?: string
          is_active?: boolean
          prerequisites?: string | null
          school_id?: string
          school_year?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_offerings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      data_entry_assignments: {
        Row: {
          case_manager_id: string | null
          class_id: string | null
          created_at: string
          data_entry_person_id: string | null
          id: string
          is_active: boolean
          school_id: string
          student_id: string | null
        }
        ComputedFields: never
        Insert: {
          case_manager_id?: string | null
          class_id?: string | null
          created_at?: string
          data_entry_person_id?: string | null
          id?: string
          is_active?: boolean
          school_id: string
          student_id?: string | null
        }
        Update: {
          case_manager_id?: string | null
          class_id?: string | null
          created_at?: string
          data_entry_person_id?: string | null
          id?: string
          is_active?: boolean
          school_id?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "data_entry_assignments_case_manager_id_fkey"
            columns: ["case_manager_id"]
            isOneToOne: false
            referencedRelation: "case_managers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_entry_assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_entry_assignments_data_entry_person_id_fkey"
            columns: ["data_entry_person_id"]
            isOneToOne: false
            referencedRelation: "data_entry_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_entry_assignments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_entry_assignments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      data_entry_people: {
        Row: {
          created_at: string
          email: string | null
          id: string
          is_active: boolean
          name: string
          school_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          school_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          school_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "data_entry_people_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      districts: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
          class_id: string | null
          created_at: string
          goal_description: string
          goal_number: number | null
          id: string
          is_active: boolean
          school_id: string
          student_id: string
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          created_at?: string
          goal_description: string
          goal_number?: number | null
          id?: string
          is_active?: boolean
          school_id: string
          student_id: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          class_id?: string | null
          created_at?: string
          goal_description?: string
          goal_number?: number | null
          id?: string
          is_active?: boolean
          school_id?: string
          student_id?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "goals_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goals_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goals_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      inclusion_assignments: {
        Row: {
          class_period_id: string
          created_at: string
          id: string
          inclusion_teacher_id: string
          schedule_entry_id: string
          school_id: string
          school_year: string
        }
        ComputedFields: never
        Insert: {
          class_period_id: string
          created_at?: string
          id?: string
          inclusion_teacher_id: string
          schedule_entry_id: string
          school_id: string
          school_year: string
        }
        Update: {
          class_period_id?: string
          created_at?: string
          id?: string
          inclusion_teacher_id?: string
          schedule_entry_id?: string
          school_id?: string
          school_year?: string
        }
        Relationships: [
          {
            foreignKeyName: "inclusion_assignments_class_period_id_fkey"
            columns: ["class_period_id"]
            isOneToOne: false
            referencedRelation: "class_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inclusion_assignments_inclusion_teacher_id_fkey"
            columns: ["inclusion_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inclusion_assignments_schedule_entry_id_fkey"
            columns: ["schedule_entry_id"]
            isOneToOne: false
            referencedRelation: "master_schedule_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inclusion_assignments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      master_schedule_entries: {
        Row: {
          capacity: number | null
          class_period_id: string
          course_name: string | null
          created_at: string
          department: string | null
          entry_type: string
          id: string
          is_active: boolean
          needs_inclusion: boolean
          room: string | null
          school_id: string
          school_year: string
          subject: string | null
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          capacity?: number | null
          class_period_id: string
          course_name?: string | null
          created_at?: string
          department?: string | null
          entry_type?: string
          id?: string
          is_active?: boolean
          needs_inclusion?: boolean
          room?: string | null
          school_id: string
          school_year: string
          subject?: string | null
          teacher_id: string
        }
        Update: {
          capacity?: number | null
          class_period_id?: string
          course_name?: string | null
          created_at?: string
          department?: string | null
          entry_type?: string
          id?: string
          is_active?: boolean
          needs_inclusion?: boolean
          room?: string | null
          school_id?: string
          school_year?: string
          subject?: string | null
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "master_schedule_entries_class_period_id_fkey"
            columns: ["class_period_id"]
            isOneToOne: false
            referencedRelation: "class_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "master_schedule_entries_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "master_schedule_entries_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          case_manager_id: string | null
          created_at: string
          description: string | null
          ends_at: string
          id: string
          location: string | null
          outlook_event_id: string | null
          owner_user_id: string
          school_id: string
          starts_at: string
          student_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          case_manager_id?: string | null
          created_at?: string
          description?: string | null
          ends_at: string
          id?: string
          location?: string | null
          outlook_event_id?: string | null
          owner_user_id?: string
          school_id: string
          starts_at: string
          student_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          case_manager_id?: string | null
          created_at?: string
          description?: string | null
          ends_at?: string
          id?: string
          location?: string | null
          outlook_event_id?: string | null
          owner_user_id?: string
          school_id?: string
          starts_at?: string
          student_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_case_manager_id_fkey"
            columns: ["case_manager_id"]
            isOneToOne: false
            referencedRelation: "case_managers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admin_allowlist: {
        Row: {
          active: boolean
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          email: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      schools: {
        Row: {
          created_at: string
          district_id: string
          id: string
          is_active: boolean
          master_schedule_published: boolean
          name: string
          school_code: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          district_id: string
          id?: string
          is_active?: boolean
          master_schedule_published?: boolean
          name: string
          school_code?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          district_id?: string
          id?: string
          is_active?: boolean
          master_schedule_published?: boolean
          name?: string
          school_code?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schools_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
        ]
      }
      student_schedule_entries: {
        Row: {
          class_period_id: string | null
          course_name: string
          course_offering_id: string | null
          created_at: string
          id: string
          is_active: boolean
          master_schedule_entry_id: string | null
          room: string | null
          school_id: string
          school_year: string
          student_id: string
          teacher_id: string | null
        }
        ComputedFields: never
        Insert: {
          class_period_id?: string | null
          course_name: string
          course_offering_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          master_schedule_entry_id?: string | null
          room?: string | null
          school_id: string
          school_year: string
          student_id: string
          teacher_id?: string | null
        }
        Update: {
          class_period_id?: string | null
          course_name?: string
          course_offering_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          master_schedule_entry_id?: string | null
          room?: string | null
          school_id?: string
          school_year?: string
          student_id?: string
          teacher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_schedule_entries_class_period_id_fkey"
            columns: ["class_period_id"]
            isOneToOne: false
            referencedRelation: "class_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_schedule_entries_course_offering_id_fkey"
            columns: ["course_offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_schedule_entries_master_schedule_entry_id_fkey"
            columns: ["master_schedule_entry_id"]
            isOneToOne: false
            referencedRelation: "master_schedule_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_schedule_entries_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_schedule_entries_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_schedule_entries_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          archived_at: string | null
          archived_reason: string | null
          case_manager: string | null
          case_manager_id: string | null
          created_at: string
          grade_level: string | null
          graduation_year: number | null
          id: string
          is_active: boolean
          name: string
          school_id: string
          status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_reason?: string | null
          case_manager?: string | null
          case_manager_id?: string | null
          created_at?: string
          grade_level?: string | null
          graduation_year?: number | null
          id?: string
          is_active?: boolean
          name: string
          school_id: string
          status?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_reason?: string | null
          case_manager?: string | null
          case_manager_id?: string | null
          created_at?: string
          grade_level?: string | null
          graduation_year?: number | null
          id?: string
          is_active?: boolean
          name?: string
          school_id?: string
          status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_case_manager_id_fkey"
            columns: ["case_manager_id"]
            isOneToOne: false
            referencedRelation: "case_managers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "students_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      teachers: {
        Row: {
          created_at: string
          department: string | null
          email: string | null
          id: string
          is_active: boolean
          name: string
          school_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          school_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          department?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          school_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teachers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      user_memberships: {
        Row: {
          created_at: string
          district_id: string
          enabled_modules: string[]
          id: string
          is_active: boolean
          role: string
          school_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          district_id: string
          enabled_modules?: string[]
          id?: string
          is_active?: boolean
          role: string
          school_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          district_id?: string
          enabled_modules?: string[]
          id?: string
          is_active?: boolean
          role?: string
          school_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_memberships_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_memberships_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          active_school_id: string | null
          created_at: string
          display_name: string | null
          email: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active_school_id?: string | null
          created_at?: string
          display_name?: string | null
          email: string
          updated_at?: string
          user_id: string
        }
        Update: {
          active_school_id?: string | null
          created_at?: string
          display_name?: string | null
          email?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_active_school_id_fkey"
            columns: ["active_school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_progress: {
        Row: {
          accommodations_used: string | null
          case_manager_id: string
          class_id: string | null
          created_at: string
          entered_by_id: string | null
          entered_by_user_id: string | null
          goal_id: string | null
          id: string
          progress_notes: string
          review_date: string | null
          school_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          accommodations_used?: string | null
          case_manager_id: string
          class_id?: string | null
          created_at?: string
          entered_by_id?: string | null
          entered_by_user_id?: string | null
          goal_id?: string | null
          id?: string
          progress_notes: string
          review_date?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          accommodations_used?: string | null
          case_manager_id?: string
          class_id?: string | null
          created_at?: string
          entered_by_id?: string | null
          entered_by_user_id?: string | null
          goal_id?: string | null
          id?: string
          progress_notes?: string
          review_date?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_progress_case_manager_id_fkey"
            columns: ["case_manager_id"]
            isOneToOne: false
            referencedRelation: "case_managers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_progress_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_progress_entered_by_id_fkey"
            columns: ["entered_by_id"]
            isOneToOne: false
            referencedRelation: "data_entry_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_progress_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_progress_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_progress_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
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
