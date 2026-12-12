package com.tvt.mp3.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.tvt.mp3.backend.entity.Genre;

@Repository
public interface GenreRepository extends JpaRepository<Genre, Long> {
  
}